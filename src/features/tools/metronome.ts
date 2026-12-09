/**
 * Metronome engine.
 * Clicks are scheduled on the AudioContext clock with a look-ahead window; a Web Worker
 * provides the wake-ups, so a busy main thread (PDF rendering, ink) cannot make it drift.
 */
import { create } from 'zustand';
import { audioContext, setAudioSession } from '@/lib/audio';
import { useSettings, type TimeSig } from '@/store/settings';
import { accentPattern, clampBpm } from './meter';

const LOOKAHEAD = 0.12; // seconds scheduled in advance
const TICK_MS = 25;

/** Soft, rounded click: sine with a short attack and a fast exponential decay. */
const VOICES = [
  { freq: 520, gain: 0.55 }, // ordinary beat
  { freq: 620, gain: 0.7 },  // group accent (compound meters)
  { freq: 780, gain: 1.0 },  // downbeat
];

function click(ctx: AudioContext, out: AudioNode, time: number, level: number) {
  const v = VOICES[level];
  const osc = ctx.createOscillator();
  const body = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = v.freq;
  body.type = 'sine';
  body.frequency.value = v.freq * 1.5;
  const bg = ctx.createGain();
  bg.gain.value = 0.18;
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(v.gain, time + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0008, time + 0.09);
  osc.connect(g);
  body.connect(bg).connect(g);
  g.connect(out);
  osc.start(time); body.start(time);
  osc.stop(time + 0.1); body.stop(time + 0.1);
}

function makeTicker(onTick: () => void) {
  try {
    const src = `let id;onmessage=e=>{clearInterval(id);if(e.data>0)id=setInterval(()=>postMessage(0),e.data)}`;
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = onTick;
    return { start: () => w.postMessage(TICK_MS), stop: () => w.postMessage(0) };
  } catch {
    let id = 0;
    return { start: () => { id = window.setInterval(onTick, TICK_MS); }, stop: () => clearInterval(id) };
  }
}

export interface ScheduledBeat { time: number; index: number; level: number }

interface MetronomeState {
  running: boolean;
  bpm: number;
  sig: TimeSig;
  volume: number;
  start: () => void;
  stop: () => void;
  toggle: () => void;
  setBpm: (v: number) => void;
  setSig: (s: TimeSig) => void;
  setVolume: (v: number) => void;
}

let nextTime = 0;
let beat = 0;
let master: GainNode | null = null;
/** Beats already handed to the audio clock (read by the visual indicator). */
export const scheduled: ScheduledBeat[] = [];

const ticker = makeTicker(() => schedule());

function schedule() {
  const { running, sig } = useMetronome.getState();
  if (!running) return;
  const ctx = audioContext();
  const pattern = accentPattern(sig);
  // If the tab was suspended, skip ahead instead of firing a burst of late clicks.
  if (nextTime < ctx.currentTime - 0.05) nextTime = ctx.currentTime + 0.05;
  while (nextTime < ctx.currentTime + LOOKAHEAD) {
    const level = pattern[beat % pattern.length];
    click(ctx, master!, nextTime, level);
    scheduled.push({ time: nextTime, index: beat % pattern.length, level });
    if (scheduled.length > 32) scheduled.splice(0, scheduled.length - 32);
    nextTime += 60 / useMetronome.getState().bpm;
    beat++;
  }
}

const persist = () => {
  const { bpm, sig, volume } = useMetronome.getState();
  useSettings.getState().set({ metronome: { bpm, sig, volume } });
};

export const useMetronome = create<MetronomeState>((set, get) => ({
  running: false,
  ...useSettings.getState().metronome,
  start() {
    if (get().running) return;
    const ctx = audioContext();
    setAudioSession('playback');
    if (!master) { master = ctx.createGain(); master.connect(ctx.destination); }
    master.gain.value = get().volume;
    nextTime = ctx.currentTime + 0.06;
    beat = 0;
    scheduled.length = 0;
    set({ running: true });
    schedule();
    ticker.start();
  },
  stop() {
    ticker.stop();
    set({ running: false });
    scheduled.length = 0;
  },
  toggle() { if (get().running) get().stop(); else get().start(); },
  setBpm(v) { set({ bpm: clampBpm(v) }); persist(); },
  setSig(sig) {
    set({ sig });
    beat = 0; // restart the bar on the downbeat
    persist();
  },
  setVolume(v) {
    set({ volume: v });
    if (master) master.gain.setTargetAtTime(v, master.context.currentTime, 0.02);
    persist();
  },
}));

/** Apply saved preferences once settings have loaded. */
export function syncMetronomeFromSettings() {
  if (!useMetronome.getState().running) useMetronome.setState(useSettings.getState().metronome);
}
