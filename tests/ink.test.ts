import { describe, expect, it } from 'vitest';
import { erasePartial, outline, smoothInput } from '@/features/annotate/geometry';
import type { Stroke } from '@/lib/types';

const pen = (pts: number[], pressure = true): Stroke => ({ id: 's', tool: 'pen', color: 'blue', size: 1.6, pts, pressure });

describe('ink geometry', () => {
  it('interpolates sparse samples along a curve through every sample', () => {
    // A quarter circle sampled at only 5 points.
    const pts: number[] = [];
    for (let i = 0; i <= 4; i++) { const a = (i / 4) * (Math.PI / 2); pts.push(100 * Math.cos(a), 100 * Math.sin(a), 0.5); }
    const out = smoothInput(pts, true);
    expect(out.length).toBeGreaterThan(30);
    for (let i = 0; i <= 4; i++) {
      const hit = out.some(([x, y]) => Math.hypot(x - pts[i * 3], y - pts[i * 3 + 1]) < 1e-6);
      expect(hit).toBe(true);
    }
    // Interpolated points stay close to the true arc (radius 100), not on the chords.
    const worst = Math.max(...out.map(([x, y]) => Math.abs(Math.hypot(x, y) - 100)));
    expect(worst).toBeLessThan(1.5);
  });

  it('filters pressure spikes', () => {
    const pts = [0, 0, 0.5, 10, 0, 0.5, 20, 0, 1, 30, 0, 0.5, 40, 0, 0.5];
    const ps = smoothInput(pts, true).map((p) => p[2]);
    expect(Math.max(...ps)).toBeLessThan(0.75);
  });

  it('produces a closed outline with round ends for short and long strokes', () => {
    expect(outline(pen([5, 5, 0.5])).length).toBeGreaterThan(4); // a dot
    expect(outline(pen([0, 0, 0.4, 50, 10, 0.7, 100, 0, 0.5])).length).toBeGreaterThan(20);
  });

  it('partial erase splits a stroke in two', () => {
    const pts: number[] = [];
    for (let x = 0; x <= 100; x += 5) pts.push(x, 0, 0.5);
    let n = 0;
    const pieces = erasePartial(pen(pts), 50, 0, 4, () => `p${n++}`)!;
    expect(pieces.length).toBe(2);
    expect(pieces[0].pts.at(-3)!).toBeLessThan(50);
    expect(pieces[1].pts[0]).toBeGreaterThan(50);
  });
});
