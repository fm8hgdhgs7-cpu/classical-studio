/**
 * Ink geometry: pressure-sensitive outlines (perfect-freehand), hit testing and partial erasing.
 * Pure functions, unit-tested in tests/ink.test.ts.
 */
import { getStroke } from 'perfect-freehand';
import type { InkColor, InkTool, Stroke } from '@/lib/types';

/** Pen colours: intense, legible on white paper, not fluorescent. */
export const PEN_COLORS: Record<InkColor, string> = {
  red: '#D0312D',
  yellow: '#E0A100',
  blue: '#1D5FD0',
  green: '#178A43',
};
/** Highlighter colours, drawn translucent with multiply so the notation stays readable. */
export const HIGHLIGHT_COLORS: Record<InkColor, string> = {
  red: '#FF7A7A',
  yellow: '#FFE04A',
  blue: '#6CC0FF',
  green: '#7EE29A',
};
export const HIGHLIGHT_ALPHA = 0.42;

export const PEN_SIZES = [0.8, 1.2, 1.6, 2.4, 3.4];
export const HIGHLIGHTER_SIZES = [6, 9, 12, 16, 22];

export function strokeColor(tool: InkTool, color: InkColor) {
  return tool === 'pen' ? PEN_COLORS[color] : HIGHLIGHT_COLORS[color];
}

/**
 * Rounded, steady input for the outline:
 *  - pressure is low-pass filtered, so the line width breathes instead of flickering;
 *  - positions are interpolated with a Catmull-Rom spline (≈ every 1.2 units), so a fast
 *    Pencil curve sampled sparsely is still drawn as a curve, not as straight segments.
 */
export function smoothInput(pts: number[], pressure: boolean): number[][] {
  const n = pts.length / 3;
  const P: number[] = [];
  let pr = pressure ? pts[2] : 0.5;
  for (let i = 0; i < n; i++) {
    if (pressure) pr = i === 0 ? pts[2] : pr + (pts[i * 3 + 2] - pr) * 0.35;
    P.push(pr);
  }
  if (n < 3) return Array.from({ length: n }, (_, i) => [pts[i * 3], pts[i * 3 + 1], P[i]]);
  const X = (i: number) => pts[Math.max(0, Math.min(n - 1, i)) * 3];
  const Y = (i: number) => pts[Math.max(0, Math.min(n - 1, i)) * 3 + 1];
  const cr = (a: number, b: number, c: number, d: number, t: number) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
  };
  const out: number[][] = [];
  for (let i = 0; i < n - 1; i++) {
    const d = Math.hypot(X(i + 1) - X(i), Y(i + 1) - Y(i));
    const steps = Math.min(10, Math.max(1, Math.ceil(d / 1.2)));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push([cr(X(i - 1), X(i), X(i + 1), X(i + 2), t), cr(Y(i - 1), Y(i), Y(i + 1), Y(i + 2), t), P[i] + (P[i + 1] - P[i]) * t]);
    }
  }
  out.push([X(n - 1), Y(n - 1), P[n - 1]]);
  return out;
}

/** Outline polygon of a stroke, in the stroke's own coordinates. */
export function outline(s: Pick<Stroke, 'tool' | 'size' | 'pts' | 'pressure'>, last = true): number[][] {
  const input = smoothInput(s.pts, s.pressure);
  if (s.tool === 'highlighter') {
    return getStroke(input, {
      size: s.size, thinning: 0, smoothing: 0.65, streamline: 0.3, simulatePressure: false, last,
      start: { cap: true }, end: { cap: true },
    });
  }
  return getStroke(input, {
    // Pencil pressure varies the width between ~55% and ~125% of the nominal size.
    size: s.size * 1.9,
    thinning: s.pressure ? 0.48 : 0.35,
    smoothing: 0.62,
    streamline: 0.22,
    simulatePressure: !s.pressure,
    easing: (t) => Math.sin((t * Math.PI) / 2),
    // Round ends, no taper: notes and slurs keep their full weight to the tip.
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
    last,
  });
}

/** Smooth closed path through the outline points (quadratic curves through midpoints). */
export function outlinePath(points: number[][]): Path2D {
  const p = new Path2D();
  const n = points.length;
  if (n < 2) return p;
  p.moveTo(points[0][0], points[0][1]);
  for (let i = 0; i < n; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % n];
    p.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  p.closePath();
  return p;
}

/** Same path as SVG "d" (used for the PDF export). Optional point transform. */
export function outlineSvg(points: number[][], map: (x: number, y: number) => [number, number] = (x, y) => [x, y]): string {
  const n = points.length;
  if (n < 2) return '';
  const q = points.map(([x, y]) => map(x, y));
  const f = (v: number) => v.toFixed(2);
  let d = `M${f(q[0][0])} ${f(q[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = q[i];
    const [x1, y1] = q[(i + 1) % n];
    d += `Q${f(x0)} ${f(y0)} ${f((x0 + x1) / 2)} ${f((y0 + y1) / 2)}`;
  }
  return d + 'Z';
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, last = true) {
  const pts = outline(s, last);
  if (pts.length < 2) return;
  ctx.save();
  ctx.fillStyle = strokeColor(s.tool, s.color);
  if (s.tool === 'highlighter') {
    ctx.globalAlpha = HIGHLIGHT_ALPHA;
    ctx.globalCompositeOperation = 'multiply';
  }
  ctx.fill(outlinePath(pts));
  ctx.restore();
}

/** Axis-aligned bounds of a stroke, padded by half its width. */
export function bounds(s: Stroke) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.pts.length; i += 3) {
    const x = s.pts[i], y = s.pts[i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const pad = s.size;
  return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx - px, cy = ay + t * dy - py;
  return cx * cx + cy * cy;
}

/** Does a circle of radius r at (x, y) touch the stroke? */
export function hits(s: Stroke, x: number, y: number, r: number) {
  const reach = r + s.size * (s.tool === 'pen' ? 1.1 : 0.5);
  const b = bounds(s);
  if (x < b.x0 - r || x > b.x1 + r || y < b.y0 - r || y > b.y1 + r) return false;
  const p = s.pts;
  if (p.length <= 3) return (p[0] - x) ** 2 + (p[1] - y) ** 2 <= reach * reach;
  for (let i = 3; i < p.length; i += 3) {
    if (segDist2(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) <= reach * reach) return true;
  }
  return false;
}

/** Insert points so consecutive samples are at most `step` apart (keeps partial erasing precise). */
export function densify(pts: number[], step: number): number[] {
  const out: number[] = [pts[0], pts[1], pts[2]];
  for (let i = 3; i < pts.length; i += 3) {
    const ax = pts[i - 3], ay = pts[i - 2], ap = pts[i - 1];
    const bx = pts[i], by = pts[i + 1], bp = pts[i + 2];
    const d = Math.hypot(bx - ax, by - ay);
    const n = Math.floor(d / step);
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t);
    }
    out.push(bx, by, bp);
  }
  return out;
}

/**
 * Removes the portion of a stroke inside the eraser circle.
 * Returns null when the stroke is untouched, otherwise the remaining pieces (possibly none).
 */
export function erasePartial(s: Stroke, x: number, y: number, r: number, newId: () => string): Stroke[] | null {
  if (!hits(s, x, y, r)) return null;
  const reach = r + s.size * (s.tool === 'pen' ? 0.6 : 0.4);
  const pts = densify(s.pts, Math.max(0.5, r / 3));
  const pieces: number[][] = [];
  let cur: number[] = [];
  let touched = false;
  for (let i = 0; i < pts.length; i += 3) {
    const inside = (pts[i] - x) ** 2 + (pts[i + 1] - y) ** 2 <= reach * reach;
    if (inside) {
      touched = true;
      if (cur.length) pieces.push(cur);
      cur = [];
    } else cur.push(pts[i], pts[i + 1], pts[i + 2]);
  }
  if (cur.length) pieces.push(cur);
  if (!touched) return null;
  // Drop crumbs shorter than a couple of samples.
  return pieces.filter((p) => p.length >= 6).map((p) => ({ ...s, id: newId(), pts: p }));
}
