/**
 * Synchronization Engine – finds the time offset between two recordings of the
 * same performance (camera vs. recorder, camera vs. camera).
 */
import type { Clip } from '@/types/project';

const COARSE_RATE = 4000;
const FINE_RATE = 24000;
const MAX_REF = 40 * 60; // seconds analysed on the reference
const MAX_TGT = 12 * 60; // seconds analysed on the target

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function call<T>(msg: Record<string, unknown>, transfer: Transferable[]): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./sync.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.ok) w.resolve(e.data.result); else w.reject(new Error(e.data.error));
    };
  }
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
    worker!.postMessage({ ...msg, id }, transfer);
  });
}

/** Mono, resampled excerpt of a buffer using the browser's high-quality resampler. */
async function excerpt(buf: AudioBuffer, from: number, dur: number, rate: number): Promise<Float32Array> {
  from = Math.max(0, from);
  dur = Math.max(0.05, Math.min(dur, buf.duration - from));
  const ctx = new OfflineAudioContext(1, Math.ceil(dur * rate), rate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.channelCount = 1;
  src.connect(ctx.destination); // down-mix to mono happens automatically
  src.start(0, from, dur);
  const out = await ctx.startRendering();
  return out.getChannelData(0);
}

export interface SyncResult {
  /** refSourceTime − tgtSourceTime for the same musical event. */
  delta: number;
  /** 0 … 1 */
  confidence: number;
}

export async function findOffset(
  ref: AudioBuffer, refRange: [number, number], tgt: AudioBuffer, tgtRange: [number, number],
  onStep?: (s: string) => void,
): Promise<SyncResult> {
  const refDur = Math.min(refRange[1] - refRange[0], MAX_REF);
  const tgtDur = Math.min(tgtRange[1] - tgtRange[0], MAX_TGT);
  onStep?.('Analisi degli attacchi');
  const [a, b] = await Promise.all([
    excerpt(ref, refRange[0], refDur, COARSE_RATE),
    excerpt(tgt, tgtRange[0], tgtDur, COARSE_RATE),
  ]);
  const c = await call<{ lag: number; psr: number }>({ type: 'coarse', ref: a, tgt: b, rate: COARSE_RATE }, [a.buffer, b.buffer]);
  // tgt local t ↔ ref local t + c.lag
  let delta = refRange[0] + c.lag - tgtRange[0];

  onStep?.('Allineamento di precisione');
  // pick a 12 s window inside the overlapping region of both recordings
  const ovStartTgt = Math.max(tgtRange[0], refRange[0] - delta);
  const ovEndTgt = Math.min(tgtRange[1], refRange[1] - delta);
  const overlap = ovEndTgt - ovStartTgt;
  let corr = 0;
  if (overlap > 1) {
    const win = Math.min(12, overlap);
    const tStart = ovStartTgt + (overlap - win) / 2;
    const margin = 0.06;
    const [r, t] = await Promise.all([
      excerpt(ref, tStart + delta - margin, win + 2 * margin, FINE_RATE),
      excerpt(tgt, tStart, win, FINE_RATE),
    ]);
    const refStart = Math.max(0, tStart + delta - margin);
    const center = Math.round((tStart + delta - refStart) * FINE_RATE);
    const f = await call<{ lag: number; corr: number }>(
      { type: 'fine', ref: r, tgt: t, center, maxLag: Math.round(0.03 * FINE_RATE) }, [r.buffer, t.buffer]);
    delta = refStart + f.lag / FINE_RATE - tStart;
    corr = f.corr;
  }
  const confidence = Math.max(0, Math.min(1, (c.psr - 4) / 14)) * 0.6 + Math.max(0, Math.min(1, corr)) * 0.4;
  return { delta, confidence };
}

/** New timeline start for `target` so its content lines up with `reference`. */
export function alignedStart(reference: Clip, target: Clip, delta: number) {
  return reference.start - reference.offset + target.offset + delta;
}
