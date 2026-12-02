/**
 * Audio graph construction shared by live playback and offline export, so the
 * exported mix is exactly what the user hears.
 *
 *   clip source → clip gain (gain + fades) ─┐
 *   clip source → clip gain ────────────────┼→ track input → low-cut → low shelf → mid peak
 *                                           ┘   → high shelf → fader → panner → master
 */
import { dbToGain } from '@/lib/format';
import type { Clip, Timeline, Track } from '@/types/project';

export interface TrackChain {
  input: GainNode;
  lowCut: BiquadFilterNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  fader: GainNode;
  panner: StereoPannerNode;
}

export function createTrackChain(ctx: BaseAudioContext, destination: AudioNode): TrackChain {
  const input = ctx.createGain();
  const lowCut = ctx.createBiquadFilter();
  lowCut.type = 'highpass'; lowCut.Q.value = 0.707;
  const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 120;
  const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.Q.value = 0.9;
  const high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 6000;
  const fader = ctx.createGain();
  const panner = ctx.createStereoPanner();
  input.connect(lowCut).connect(low).connect(mid).connect(high).connect(fader).connect(panner).connect(destination);
  return { input, lowCut, low, mid, high, fader, panner };
}

export function anySolo(tl: Timeline) { return tl.tracks.some((t) => t.kind === 'audio' && t.solo); }
export function isAudible(track: Track, solo: boolean) { return !track.mute && (!solo || track.solo); }

/** Applies track parameters. `smooth` ramps values (live playback) to avoid zipper noise. */
export function applyTrackParams(ch: TrackChain, track: Track, audible: boolean, ctx: BaseAudioContext, smooth: boolean) {
  const eq = track.eq;
  const on = eq.enabled;
  const set = (p: AudioParam, v: number) => {
    if (smooth) { p.cancelScheduledValues(ctx.currentTime); p.setTargetAtTime(v, ctx.currentTime, 0.015); }
    else p.value = v;
  };
  set(ch.lowCut.frequency, on && eq.lowCut ? 80 : 5);
  set(ch.low.gain, on ? eq.lowGain : 0);
  set(ch.mid.gain, on ? eq.midGain : 0);
  ch.mid.frequency.value = eq.midFreq;
  set(ch.high.gain, on ? eq.highGain : 0);
  set(ch.fader.gain, audible ? track.volume : 0);
  set(ch.panner.pan, track.pan);
}

const fadeCurve = (dir: 'in' | 'out', from: number, to: number, base: number, fadeLen: number) => {
  // equal-power (sine) shape – natural for acoustic music
  const n = Math.max(32, Math.min(4096, Math.ceil((to - from) * 400)));
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (from + ((to - from) * i) / (n - 1)) / fadeLen; // 0..1 position in fade
    c[i] = base * (dir === 'in' ? Math.sin((x * Math.PI) / 2) : Math.cos((x * Math.PI) / 2));
  }
  return c;
};

/** Clip envelope value at local time t (seconds from clip start). */
export function clipEnvelope(clip: Clip, t: number): number {
  let g = dbToGain(clip.gainDb);
  if (clip.fadeIn > 0 && t < clip.fadeIn) g *= Math.sin(((t / clip.fadeIn) * Math.PI) / 2);
  const fo = clip.duration - clip.fadeOut;
  if (clip.fadeOut > 0 && t > fo) g *= Math.cos((((t - fo) / clip.fadeOut) * Math.PI) / 2);
  return Math.max(0, g);
}

/**
 * Schedules every audio clip that overlaps [from, until).
 * `when` is the context time corresponding to timeline time `from`.
 */
export function scheduleClips(
  ctx: BaseAudioContext, tl: Timeline, buffers: Map<string, AudioBuffer>, chains: Map<string, TrackChain>,
  from: number, when: number, until = Infinity,
): AudioBufferSourceNode[] {
  const sources: AudioBufferSourceNode[] = [];
  for (const track of tl.tracks) {
    if (track.kind !== 'audio') continue;
    const chain = chains.get(track.id);
    if (!chain) continue;
    for (const clip of track.clips) {
      const end = clip.start + clip.duration;
      if (end <= from || clip.start >= until) continue;
      const buffer = buffers.get(clip.assetId);
      if (!buffer) continue;
      const startTl = Math.max(clip.start, from);
      const local = startTl - clip.start;
      const srcOffset = clip.offset + local;
      if (srcOffset >= buffer.duration) continue;
      const dur = Math.min(end - startTl, buffer.duration - srcOffset);
      if (dur <= 0) continue;
      const t0 = when + (startTl - from);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const g = ctx.createGain();
      const base = dbToGain(clip.gainDb);
      g.gain.value = clipEnvelope(clip, local);
      const EPS = 1e-4;
      if (clip.fadeIn > 0 && local < clip.fadeIn) {
        const d = clip.fadeIn - local - EPS;
        if (d > 0.002) g.gain.setValueCurveAtTime(fadeCurve('in', local, clip.fadeIn, base, clip.fadeIn), t0, d);
        g.gain.setValueAtTime(base, t0 + clip.fadeIn - local);
      } else {
        g.gain.setValueAtTime(clipEnvelope(clip, local), t0);
      }
      if (clip.fadeOut > 0) {
        const fs = clip.duration - clip.fadeOut; // local fade start
        const a = Math.max(local, fs);
        const d = clip.duration - a - EPS;
        if (d > 0.002) g.gain.setValueCurveAtTime(fadeCurve('out', a - fs, clip.fadeOut, base, clip.fadeOut), t0 + (a - local) + EPS, d - EPS);
      }
      src.connect(g).connect(chain.input);
      src.start(Math.max(t0, ctx.currentTime), srcOffset + Math.max(0, ctx.currentTime - t0), dur);
      sources.push(src);
    }
  }
  return sources;
}

/** Builds the full mix graph into any context (used by offline rendering). */
export function buildMix(ctx: BaseAudioContext, tl: Timeline, buffers: Map<string, AudioBuffer>, from: number, until: number) {
  const master = ctx.createGain();
  master.gain.value = tl.masterVolume;
  master.connect(ctx.destination);
  const solo = anySolo(tl);
  const chains = new Map<string, TrackChain>();
  for (const t of tl.tracks) {
    if (t.kind !== 'audio') continue;
    const ch = createTrackChain(ctx, master);
    applyTrackParams(ch, t, isAudible(t, solo), ctx, false);
    chains.set(t.id, ch);
  }
  scheduleClips(ctx, tl, buffers, chains, from, 0, until);
}
