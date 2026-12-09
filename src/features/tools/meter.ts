import type { TimeSig } from '@/store/settings';

export const TIME_SIGS: TimeSig[] = ['1/4', '2/4', '3/4', '4/4', '5/4', '2/2', '3/8', '6/8', '9/8', '12/8'];

/**
 * Accent level of each pulse in a bar: 2 = downbeat, 1 = secondary group accent
 * (dotted-quarter groups in compound meters), 0 = ordinary beat.
 * The BPM always counts the pulse of the denominator (♩ in x/4, ♪ in x/8, 𝅗𝅥 in 2/2).
 */
export function accentPattern(sig: TimeSig): number[] {
  const [n, d] = sig.split('/').map(Number);
  if (n === 1) return [0];
  if (d === 8 && n % 3 === 0 && n > 3) return Array.from({ length: n }, (_, i) => (i === 0 ? 2 : i % 3 === 0 ? 1 : 0));
  return Array.from({ length: n }, (_, i) => (i === 0 ? 2 : 0));
}

export const pulseSymbol = (sig: TimeSig) => (sig.endsWith('/8') ? '♪' : sig === '2/2' ? '𝅗𝅥' : '♩');

export const BPM_MIN = 10;
export const BPM_MAX = 300;
export const clampBpm = (v: number) => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(v)));

/** Tap tempo: BPM from the last taps (resets after a 2 s pause). */
export function tapTempo(taps: number[]): number | null {
  if (taps.length < 2) return null;
  const iv = taps.slice(1).map((t, i) => t - taps[i]).slice(-4);
  return clampBpm(60000 / (iv.reduce((a, b) => a + b, 0) / iv.length));
}
