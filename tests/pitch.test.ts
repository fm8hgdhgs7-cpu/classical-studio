import { describe, expect, it } from 'vitest';
import { detectPitch, toNote, PitchSmoother } from '@/features/tools/pitch';

const SR = 48000;
function tone(freq: number, harmonics: number[] = [1], n = 4096, noise = 0) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    harmonics.forEach((a, k) => { v += a * Math.sin((2 * Math.PI * freq * (k + 1) * i) / SR + k); });
    out[i] = 0.3 * v + noise * (Math.random() * 2 - 1);
  }
  return out;
}
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe('pitch detection (MPM)', () => {
  for (const f of [41.2, 87.3, 110, 220, 349.2, 442, 880, 1760, 3135]) {
    it(`pure sine ${f} Hz within 1 cent`, () => {
      const r = detectPitch(tone(f), SR)!;
      expect(Math.abs(cents(r.freq, f))).toBeLessThan(1);
      expect(r.clarity).toBeGreaterThan(0.9);
    });
  }
  it('horn-like tone with weak fundamental: no octave error', () => {
    const f = 174.6; // F3
    const r = detectPitch(tone(f, [0.15, 1, 0.8, 0.6, 0.4, 0.3, 0.2]), SR)!;
    expect(Math.abs(cents(r.freq, f))).toBeLessThan(2);
  });
  it('sawtooth-like oboe tone with noise', () => {
    const f = 466.2;
    const r = detectPitch(tone(f, [1, 0.5, 0.33, 0.25, 0.2], 4096, 0.03), SR)!;
    expect(Math.abs(cents(r.freq, f))).toBeLessThan(2);
  });
  it('silence returns null', () => {
    expect(detectPitch(new Float32Array(4096), SR)).toBeNull();
  });
});

describe('note naming relative to the reference', () => {
  it('A4 at 442 Hz reference is 0 cents', () => {
    const n = toNote(442, 442);
    expect(n.name).toBe('A'); expect(n.octave).toBe(4); expect(Math.abs(n.cents)).toBeLessThan(1e-9);
  });
  it('440 Hz is flat against 442', () => {
    expect(toNote(440, 442).cents).toBeCloseTo(-7.85, 1);
  });
  it('sharp detection and Italian names', () => {
    const n = toNote(442 * 2 ** (10 / 1200) * 2 ** (3 / 12), 442, 'it'); // C5 +10c
    expect(n.name).toBe('Do'); expect(n.octave).toBe(5); expect(n.cents).toBeCloseTo(10, 5);
  });
  it('reference 435 Hz', () => {
    expect(toNote(435, 435).cents).toBeCloseTo(0, 9);
    expect(toNote(442, 435).cents).toBeGreaterThan(20);
  });
});

describe('smoother', () => {
  it('ignores a single-frame octave glitch', () => {
    const s = new PitchSmoother();
    for (let i = 0; i < 5; i++) s.push(442, 442);
    const r = s.push(884, 442)!;
    expect(r.midi).toBe(69);
  });
  it('follows a real note change after confirmation', () => {
    const s = new PitchSmoother();
    for (let i = 0; i < 5; i++) s.push(442, 442);
    s.push(496.1, 442); s.push(496.1, 442);
    expect(s.push(496.1, 442)!.midi).toBe(71);
  });
});
