/**
 * Waveform renderer. Uses peak mipmaps when zoomed out and the raw decoded
 * samples when zoomed in (down to individual samples), so editing can be
 * sample-accurate.
 */
import type { Peaks } from '@/types/project';

export interface WaveDrawOpts {
  peaks?: Peaks;
  buffer?: AudioBuffer;
  srcFrom: number; // seconds in source
  srcTo: number;
  width: number; // CSS px
  height: number;
  color: string;
  /** Per-pixel gain (clip gain + fades) to visualise the envelope. */
  envelope?: (srcTime: number) => number;
  /** Vertical zoom (1 = full scale). */
  scale?: number;
}

export function drawWaveform(canvas: HTMLCanvasElement, o: WaveDrawOpts) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.max(1, Math.round(o.width * dpr));
  const H = Math.max(1, Math.round(o.height * dpr));
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  const mid = H / 2;
  const amp = (H / 2) * 0.94 * (o.scale ?? 1);
  g.fillStyle = o.color;
  g.strokeStyle = o.color;

  const sr = o.buffer?.sampleRate ?? o.peaks?.sampleRate ?? 48000;
  const span = o.srcTo - o.srcFrom;
  if (span <= 0) return;
  const samplesPerPx = (span * sr) / W;

  // centre line
  g.globalAlpha = 0.35;
  g.fillRect(0, Math.floor(mid), W, Math.max(1, dpr * 0.5));
  g.globalAlpha = 1;

  const env = o.envelope;
  const timeAt = (x: number) => o.srcFrom + (x / W) * span;

  if (o.buffer && samplesPerPx < 48) {
    const chans = Array.from({ length: Math.min(2, o.buffer.numberOfChannels) }, (_, c) => o.buffer!.getChannelData(c));
    const len = chans[0].length;
    if (samplesPerPx < 1.5) {
      // individual samples: draw the actual signal
      const s0 = Math.max(0, Math.floor(o.srcFrom * sr) - 1);
      const s1 = Math.min(len - 1, Math.ceil(o.srcTo * sr) + 1);
      g.lineWidth = Math.max(1, dpr);
      g.beginPath();
      for (let s = s0; s <= s1; s++) {
        let v = 0; for (const ch of chans) v += ch[s]; v /= chans.length;
        const t = s / sr;
        const x = ((t - o.srcFrom) / span) * W;
        const y = mid - v * amp * (env ? env(t) : 1);
        if (s === s0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      if (samplesPerPx < 0.15) {
        for (let s = s0; s <= s1; s++) {
          let v = 0; for (const ch of chans) v += ch[s]; v /= chans.length;
          const t = s / sr;
          const x = ((t - o.srcFrom) / span) * W;
          g.beginPath(); g.arc(x, mid - v * amp * (env ? env(t) : 1), 2.2 * dpr, 0, Math.PI * 2); g.fill();
        }
      }
      return;
    }
    for (let x = 0; x < W; x++) {
      const a = Math.floor(timeAt(x) * sr), b = Math.max(a + 1, Math.floor(timeAt(x + 1) * sr));
      if (a >= len || b <= 0) continue;
      let mn = 0, mx = 0;
      for (const ch of chans) for (let s = Math.max(0, a); s < Math.min(len, b); s++) { const v = ch[s]; if (v < mn) mn = v; if (v > mx) mx = v; }
      const e = env ? env(timeAt(x + 0.5)) : 1;
      const y0 = mid - mx * amp * e, y1 = mid - mn * amp * e;
      g.fillRect(x, y0, 1, Math.max(dpr * 0.6, y1 - y0));
    }
    return;
  }

  const p = o.peaks;
  if (!p) return;
  const peaksPerPx = samplesPerPx / p.samplesPerPeak;
  let level = 0;
  while (level < p.levels.length - 1 && Math.pow(4, level + 1) <= peaksPerPx) level++;
  const data = p.levels[level];
  const perEntry = p.samplesPerPeak * Math.pow(4, level); // samples per entry
  const n = data.length / 2;
  for (let x = 0; x < W; x++) {
    const a = Math.floor((timeAt(x) * sr) / perEntry);
    const b = Math.max(a + 1, Math.floor((timeAt(x + 1) * sr) / perEntry));
    if (a >= n || b <= 0) continue;
    let mn = 0, mx = 0;
    for (let i = Math.max(0, a); i < Math.min(n, b); i++) { if (data[i * 2] < mn) mn = data[i * 2]; if (data[i * 2 + 1] > mx) mx = data[i * 2 + 1]; }
    const e = env ? env(timeAt(x + 0.5)) : 1;
    const y0 = mid - Math.min(1.05, mx * e) * amp, y1 = mid - Math.max(-1.05, mn * e) * amp;
    g.fillRect(x, y0, 1, Math.max(dpr * 0.6, y1 - y0));
  }
}
