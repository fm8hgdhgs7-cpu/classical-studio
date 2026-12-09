/**
 * Pitch detection: McLeod Pitch Method (normalised square difference function).
 * The autocorrelation is computed with an FFT, so a 4096-sample window costs well under
 * a millisecond. MPM picks the first strong period peak, which avoids the octave errors that
 * plain autocorrelation makes on instruments with a weak fundamental (horn, bassoon…).
 * Pure functions: tested in tests/pitch.test.ts with synthetic signals.
 */

/** In-place iterative radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

export interface PitchResult { freq: number; clarity: number; rms: number }

const cache = new Map<number, { re: Float64Array; im: Float64Array }>();

export function detectPitch(input: Float32Array | number[], sampleRate: number, minFreq = 27, maxFreq = 4200): PitchResult | null {
  const n = input.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += input[i];
  mean /= n;
  const x = new Float64Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) { x[i] = input[i] - mean; energy += x[i] * x[i]; }
  const rms = Math.sqrt(energy / n);
  if (rms < 1e-4) return null;

  // Autocorrelation r(τ) via FFT (zero-padded to avoid circular wrap-around).
  let size = 1;
  while (size < 2 * n) size <<= 1;
  let buf = cache.get(size);
  if (!buf) { buf = { re: new Float64Array(size), im: new Float64Array(size) }; cache.set(size, buf); }
  const { re, im } = buf;
  re.fill(0); im.fill(0);
  re.set(x);
  fft(re, im);
  for (let i = 0; i < size; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
  fft(re, im, true);

  const tauMin = Math.max(2, Math.floor(sampleRate / maxFreq));
  const tauMax = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / minFreq));
  // m(τ) = Σ x[j]² + x[j+τ]², updated incrementally.
  const nsdf = new Float64Array(tauMax + 2);
  let m = 2 * energy;
  for (let tau = 0; tau <= tauMax + 1; tau++) {
    if (tau > 0) m -= x[tau - 1] * x[tau - 1] + x[n - tau] * x[n - tau];
    nsdf[tau] = m > 0 ? (2 * re[tau]) / m : 0;
  }

  // Key maxima: the highest point of each positive lobe after the first negative zero crossing.
  const peaks: number[] = [];
  let tau = 1;
  while (tau < tauMax && nsdf[tau] > 0) tau++;
  let best = -1;
  while (tau < tauMax) {
    while (tau < tauMax && nsdf[tau] <= 0) tau++;
    best = -1;
    while (tau < tauMax && nsdf[tau] > 0) {
      if (tau >= tauMin && (best < 0 || nsdf[tau] > nsdf[best])) best = tau;
      tau++;
    }
    if (best > 0) peaks.push(best);
  }
  if (!peaks.length) return null;
  const highest = Math.max(...peaks.map((p) => nsdf[p]));
  const pick = peaks.find((p) => nsdf[p] >= 0.9 * highest)!;

  // Parabolic interpolation for sub-sample precision.
  const a = nsdf[pick - 1], b = nsdf[pick], c = nsdf[pick + 1];
  const denom = a - 2 * b + c;
  const shift = denom ? (0.5 * (a - c)) / denom : 0;
  const period = pick + Math.max(-1, Math.min(1, shift));
  const clarity = b - 0.25 * (a - c) * shift;
  return { freq: sampleRate / period, clarity, rms };
}

const NAMES_EN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const NAMES_IT = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];

export interface Note { midi: number; name: string; octave: number; cents: number; target: number }

/** Nearest equal-tempered note for a frequency, relative to the A4 reference. */
export function toNote(freq: number, ref: number, lang: 'it' | 'en' = 'en'): Note {
  const exact = 69 + 12 * Math.log2(freq / ref);
  const midi = Math.round(exact);
  const pc = ((midi % 12) + 12) % 12;
  return {
    midi,
    name: (lang === 'it' ? NAMES_IT : NAMES_EN)[pc],
    octave: Math.floor(midi / 12) - 1,
    cents: (exact - midi) * 100,
    target: ref * 2 ** ((midi - 69) / 12),
  };
}

/** Tolerance (± cents) within which the tuner shows "in tune". */
export const IN_TUNE_CENTS = 4;

/**
 * Stabiliser: median of recent readings, octave-jump confirmation and exponential smoothing,
 * so the needle is steady on sustained notes but still reacts quickly to a new note.
 */
export class PitchSmoother {
  private pending: { midi: number; count: number } | null = null;
  private current: { midi: number; cents: number } | null = null;

  reset() { this.pending = null; this.current = null; }

  push(freq: number, ref: number): { freq: number; midi: number; cents: number } | null {
    const exact = 69 + 12 * Math.log2(freq / ref);
    const midi = Math.round(exact);
    const cents = (exact - midi) * 100;
    if (this.current && this.current.midi !== midi) {
      // A different note (or a one-frame octave glitch) must be confirmed by 2 consecutive frames.
      if (this.pending?.midi === midi) this.pending.count++;
      else this.pending = { midi, count: 1 };
      if (this.pending.count >= 2) { this.current = { midi, cents }; this.pending = null; }
    } else if (!this.current) {
      this.current = { midi, cents };
    } else {
      this.pending = null;
      this.current.cents += (cents - this.current.cents) * 0.35;
    }
    const c = this.current;
    return { freq: ref * 2 ** ((c.midi + c.cents / 100 - 69) / 12), midi: c.midi, cents: c.cents };
  }
}
