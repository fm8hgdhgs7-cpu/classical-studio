/**
 * Live playback engine. The AudioContext clock is the master clock for the
 * whole app: the video preview follows `visualPosition()`, which compensates for
 * the output latency of the device so picture and sound line up.
 */
import { getAudioContext, unlockAudio } from './context';
import { anySolo, applyTrackParams, createTrackChain, isAudible, scheduleClips, type TrackChain } from './graph';
import { MediaLibrary } from '@/engine/media/mediaLibrary';
import { timelineDuration } from '@/features/timeline/timelineOps';
import type { Timeline } from '@/types/project';

type Listener = () => void;

function structureKey(tl: Timeline) {
  // anything that requires re-scheduling sources
  return tl.tracks.map((t) => t.id + ':' + t.kind + ':' + t.clips.map((c) => [c.assetId, c.start, c.offset, c.duration, c.gainDb, c.fadeIn, c.fadeOut].join(',')).join('|')).join(';');
}

class AudioEngineImpl {
  private timeline: Timeline | null = null;
  private structure = '';
  private chains = new Map<string, TrackChain>();
  private sources: AudioBufferSourceNode[] = [];
  private master: GainNode | null = null;
  private analysers: [AnalyserNode, AnalyserNode] | null = null;
  private meterData = new Float32Array(2048);
  private startCtxTime = 0;
  private startPos = 0;
  private pausedPos = 0;
  private raf = 0;
  private listeners = new Set<Listener>();
  playing = false;
  /** Set by studios: where to stop automatically (end of content). */
  private endTime = 0;

  subscribe(l: Listener) { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
  private emit() { for (const l of this.listeners) l(); }

  get position(): number {
    if (!this.playing) return this.pausedPos;
    return this.startPos + Math.max(0, getAudioContext().currentTime - this.startCtxTime);
  }

  /** Position of the sound currently coming out of the speakers. */
  visualPosition(): number {
    if (!this.playing) return this.pausedPos;
    const ctx = getAudioContext();
    const lat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
    return Math.max(this.startPos, this.position - lat);
  }

  private ensureMaster() {
    if (this.master) return this.master;
    const ctx = getAudioContext();
    this.master = ctx.createGain();
    const split = ctx.createChannelSplitter(2);
    const aL = ctx.createAnalyser(); const aR = ctx.createAnalyser();
    aL.fftSize = aR.fftSize = 2048;
    this.master.connect(ctx.destination);
    this.master.connect(split);
    split.connect(aL, 0); split.connect(aR, 1);
    this.analysers = [aL, aR];
    return this.master;
  }

  /** Peak levels (linear) of the master output, for meters. */
  levels(): [number, number] {
    if (!this.analysers || !this.playing) return [0, 0];
    return this.analysers.map((a) => {
      a.getFloatTimeDomainData(this.meterData);
      let p = 0;
      for (let i = 0; i < this.meterData.length; i++) { const v = Math.abs(this.meterData[i]); if (v > p) p = v; }
      return p;
    }) as [number, number];
  }

  /** Called whenever the edited timeline changes. */
  setTimeline(tl: Timeline | null) {
    const prev = this.timeline;
    this.timeline = tl;
    if (!tl) { this.pause(); return; }
    this.endTime = timelineDuration(tl);
    const key = structureKey(tl);
    const structural = key !== this.structure;
    this.structure = key;
    if (!this.playing) return;
    const ctx = getAudioContext();
    const sameTracks = prev && prev.tracks.length === tl.tracks.length && prev.tracks.every((t, i) => t.id === tl.tracks[i].id);
    if (structural || !sameTracks) { this.restart(this.position); return; }
    // live mix changes (volume, pan, EQ, mute/solo, master) – no glitch
    const solo = anySolo(tl);
    for (const t of tl.tracks) {
      const ch = this.chains.get(t.id);
      if (ch) applyTrackParams(ch, t, isAudible(t, solo), ctx, true);
    }
    this.master!.gain.setTargetAtTime(tl.masterVolume, ctx.currentTime, 0.015);
  }

  private teardown() {
    for (const s of this.sources) { try { s.stop(); } catch { /* already stopped */ } s.disconnect(); }
    this.sources = [];
    for (const ch of this.chains.values()) ch.panner.disconnect();
    this.chains.clear();
  }

  private restart(from: number) {
    const tl = this.timeline;
    if (!tl) return;
    const ctx = getAudioContext();
    this.teardown();
    const master = this.ensureMaster();
    master.gain.value = tl.masterVolume;
    const solo = anySolo(tl);
    for (const t of tl.tracks) {
      if (t.kind !== 'audio') continue;
      const ch = createTrackChain(ctx, master);
      applyTrackParams(ch, t, isAudible(t, solo), ctx, false);
      this.chains.set(t.id, ch);
    }
    const when = ctx.currentTime + 0.06; // small scheduling headroom
    this.sources = scheduleClips(ctx, tl, MediaLibrary.buffers, this.chains, from, when);
    this.startCtxTime = when;
    this.startPos = from;
  }

  async play(from?: number) {
    if (!this.timeline) return;
    await unlockAudio();
    const tl = this.timeline;
    const ids = tl.tracks.filter((t) => t.kind === 'audio').flatMap((t) => t.clips.map((c) => c.assetId));
    await MediaLibrary.ensureAll(ids);
    let start = from ?? this.pausedPos;
    if (start >= this.endTime - 0.01) start = 0;
    this.playing = true;
    this.restart(start);
    this.loop();
    this.emit();
  }

  pause() {
    if (!this.playing) return;
    this.pausedPos = this.position;
    this.playing = false;
    this.teardown();
    cancelAnimationFrame(this.raf);
    this.emit();
  }

  toggle() { return this.playing ? (this.pause(), Promise.resolve()) : this.play(); }

  stop() { this.pause(); this.pausedPos = 0; this.emit(); }

  seek(t: number) {
    t = Math.max(0, t);
    if (this.playing) this.restart(t);
    else this.pausedPos = t;
    this.emit();
  }

  private loop = () => {
    if (!this.playing) return;
    if (this.endTime > 0 && this.position >= this.endTime + 0.05) { this.pause(); this.pausedPos = this.endTime; this.emit(); return; }
    this.raf = requestAnimationFrame(this.loop);
  };
}

export const AudioEngine = new AudioEngineImpl();
