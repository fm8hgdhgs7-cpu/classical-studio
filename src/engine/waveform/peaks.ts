/**
 * Waveform overview ("peaks") – min/max pairs at several zoom levels (mipmaps),
 * so drawing an hour-long recording stays O(screen width).
 */
import type { Peaks } from '@/types/project';

export const SAMPLES_PER_PEAK = 256;

export class PeakBuilder {
  private level0: Float32Array;
  constructor(totalSamples: number, private sampleRate: number, private assetId: string) {
    this.level0 = new Float32Array(Math.ceil(totalSamples / SAMPLES_PER_PEAK) * 2);
  }
  /** Adds a block of audio starting at sample `pos`. */
  add(channels: Float32Array[], pos: number) {
    const L = this.level0;
    const n = channels[0].length;
    for (let i = 0; i < n; ) {
      const p = Math.floor((pos + i) / SAMPLES_PER_PEAK);
      if (p * 2 + 1 >= L.length) break;
      const stop = Math.min(n, (p + 1) * SAMPLES_PER_PEAK - pos);
      let mn = L[p * 2], mx = L[p * 2 + 1];
      for (const ch of channels) {
        for (let j = i; j < stop; j++) { const v = ch[j]; if (v < mn) mn = v; else if (v > mx) mx = v; }
      }
      L[p * 2] = mn; L[p * 2 + 1] = mx;
      i = stop;
    }
  }
  finish(): Peaks {
    const levels = [this.level0];
    while (levels.at(-1)!.length / 2 > 2000) {
      const prev = levels.at(-1)!;
      const n = Math.ceil(prev.length / 2 / 4);
      const next = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        let mn = 0, mx = 0;
        for (let k = 0; k < 4; k++) {
          const j = (i * 4 + k) * 2;
          if (j >= prev.length) break;
          if (prev[j] < mn) mn = prev[j];
          if (prev[j + 1] > mx) mx = prev[j + 1];
        }
        next[i * 2] = mn; next[i * 2 + 1] = mx;
      }
      levels.push(next);
    }
    return { assetId: this.assetId, sampleRate: this.sampleRate, samplesPerPeak: SAMPLES_PER_PEAK, levels };
  }
}

/** Computes peaks from a full AudioBuffer, yielding to the UI every few chunks. */
export async function peaksFromBuffer(buffer: AudioBuffer, assetId: string): Promise<Peaks> {
  const b = new PeakBuilder(buffer.length, buffer.sampleRate, assetId);
  const CHUNK = SAMPLES_PER_PEAK * 4096;
  const chans = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  for (let pos = 0; pos < buffer.length; pos += CHUNK) {
    b.add(chans.map((c) => c.subarray(pos, Math.min(buffer.length, pos + CHUNK))), pos);
    if ((pos / CHUNK) % 8 === 7) await new Promise((r) => setTimeout(r, 0));
  }
  return b.finish();
}
