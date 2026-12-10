/**
 * Annotation canvas over one page segment.
 *  - Apple Pencil (pointerType "pen") draws; fingers keep turning pages unless finger drawing is on.
 *  - Coalesced pointer events are used so fast Pencil strokes keep every sample (~240 Hz on iPad).
 *  - The stroke being drawn lives on its own canvas and is redrawn every frame; finished
 *    strokes are rasterised once on the layer below, with cached paths.
 */
import { useEffect, useRef } from 'react';
import { useInk } from './inkStore';
import { useTool } from './toolStore';
import { HIGHLIGHT_ALPHA, erasePartial, hits, outline, outlinePath, strokeColor } from './geometry';
import { useSettings } from '@/store/settings';
import { uid } from '@/lib/id';
import type { Stroke } from '@/lib/types';

const pathCache = new WeakMap<Stroke, Path2D>();
function pathOf(s: Stroke) {
  let p = pathCache.get(s);
  if (!p) { p = outlinePath(outline(s)); pathCache.set(s, p); }
  return p;
}

/** While a Pencil is on the glass, finger touches are ignored (palm rejection). */
export const penState = { active: false };

function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  for (const s of strokes) {
    ctx.fillStyle = strokeColor(s.tool, s.color);
    if (s.tool === 'highlighter') {
      ctx.globalAlpha = HIGHLIGHT_ALPHA;
      ctx.globalCompositeOperation = 'multiply';
    } else {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fill(pathOf(s));
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

export function InkLayer({ page, y0, scale, cssW, cssH, zoom = 1 }: { page: number; y0: number; scale: number; cssW: number; cssH: number; zoom?: number }) {
  const base = useRef<HTMLCanvasElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const strokes = useInk((s) => s.pages[page]);
  const tool = useTool((s) => s.tool);
  /** Strokes shown while an erase gesture is in progress (committed at the end). */
  const working = useRef<Stroke[] | null>(null);
  // Backing-store density: screen density × zoom, within a pixel budget per canvas.
  const dpr = Math.min(Math.min(window.devicePixelRatio || 1, 3) * zoom, Math.sqrt(8_000_000 / Math.max(1, cssW * cssH)));

  const redraw = () => {
    const c = base.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, -y0 * dpr * scale);
    paint(ctx, working.current ?? strokes ?? []);
  };

  useEffect(() => {
    for (const c of [base.current, live.current]) {
      if (!c) continue;
      c.width = Math.round(cssW * dpr);
      c.height = Math.round(cssH * dpr);
    }
    redraw();
  }, [cssW, cssH, scale, y0, dpr]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(redraw, [strokes]);
  useEffect(() => () => {
    for (const c of [base.current, live.current]) if (c) c.width = c.height = 0; // free memory on Safari
  }, []);

  const g = useRef<{ id: number; stroke?: Stroke; before?: Stroke[]; raf: number; rect: DOMRect } | null>(null);

  // The rect is the on-screen (possibly zoomed) box: map back to page coordinates.
  const toPage = (e: { clientX: number; clientY: number }, rect: DOMRect): [number, number] => [
    ((e.clientX - rect.left) * (cssW / rect.width)) / scale,
    ((e.clientY - rect.top) * (cssH / rect.height)) / scale + y0,
  ];

  const drawLive = () => {
    const cur = g.current;
    const c = live.current;
    if (!c || !cur) return;
    cur.raf = 0;
    const ctx = c.getContext('2d', { desynchronized: true } as CanvasRenderingContext2DSettings)!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    if (!cur.stroke) return;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, -y0 * dpr * scale);
    const s = cur.stroke;
    ctx.fillStyle = strokeColor(s.tool, s.color);
    if (s.tool === 'highlighter') ctx.globalAlpha = HIGHLIGHT_ALPHA;
    // Same outline as the committed stroke: nothing shifts when the Pencil lifts.
    ctx.fill(outlinePath(outline(s)));
    ctx.globalAlpha = 1;
  };

  const eraseAt = (x: number, y: number) => {
    const r = 9 / (scale * zoom); // ~9 screen points, whatever the zoom
    const list = working.current ?? [];
    const mode = useSettings.getState().eraserMode;
    let changed = false;
    const next: Stroke[] = [];
    for (const s of list) {
      if (mode === 'stroke') {
        if (hits(s, x, y, r)) { changed = true; continue; }
        next.push(s);
      } else {
        const pieces = erasePartial(s, x, y, r, uid);
        if (pieces) { changed = true; next.push(...pieces); } else next.push(s);
      }
    }
    if (changed) { working.current = next; redraw(); }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const t = useTool.getState().tool;
    if (t === 'none' || g.current) return;
    const finger = e.pointerType === 'touch';
    if (finger && (!useSettings.getState().fingerDrawing || penState.active)) return; // let navigation have it
    if (e.button > 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    if (e.pointerType === 'pen') penState.active = true;
    const rect = e.currentTarget.getBoundingClientRect();
    const [x, y] = toPage(e, rect);
    if (t === 'eraser') {
      g.current = { id: e.pointerId, raf: 0, rect, before: strokes ?? [] };
      working.current = [...(strokes ?? [])];
      eraseAt(x, y);
      return;
    }
    const conf = useSettings.getState()[t];
    const isPen = e.pointerType === 'pen';
    const stroke: Stroke = { id: uid(), tool: t, color: conf.color, size: conf.size, pts: [x, y, isPen ? Math.max(0.05, e.pressure) : 0.5], pressure: isPen };
    g.current = { id: e.pointerId, stroke, raf: 0, rect };
    g.current.raf = requestAnimationFrame(drawLive);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cur = g.current;
    if (!cur || cur.id !== e.pointerId) return;
    e.stopPropagation();
    const native = e.nativeEvent;
    const events = native.getCoalescedEvents?.() ?? [];
    const list = events.length ? events : [native];
    for (const ev of list) {
      const [x, y] = toPage(ev, cur.rect);
      if (cur.stroke) {
        const p = cur.stroke.pts;
        // Skip sub-pixel duplicates (they only add noise to the outline).
        const dx = x - p[p.length - 3], dy = y - p[p.length - 2];
        if (dx * dx + dy * dy < (0.25 / (scale * zoom)) ** 2) continue;
        p.push(x, y, cur.stroke.pressure ? Math.max(0.05, ev.pressure) : 0.5);
      } else eraseAt(x, y);
    }
    if (cur.stroke && !cur.raf) cur.raf = requestAnimationFrame(drawLive);
  };

  const finish = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cur = g.current;
    if (!cur || cur.id !== e.pointerId) return;
    e.stopPropagation();
    g.current = null;
    if (e.pointerType === 'pen') setTimeout(() => { penState.active = false; }, 300);
    if (cur.raf) cancelAnimationFrame(cur.raf);
    const commit = useInk.getState().commit;
    if (cur.stroke) {
      const s = cur.stroke;
      // Commit first, then clear the live canvas: the stroke never blinks.
      commit({ page, removed: [], added: [s] });
      requestAnimationFrame(() => {
        const c = live.current;
        c?.getContext('2d')!.clearRect(0, 0, c.width, c.height);
      });
    } else if (cur.before && working.current) {
      const before = cur.before, after = working.current;
      const beforeIds = new Set(before.map((s) => s.id)), afterIds = new Set(after.map((s) => s.id));
      working.current = null;
      commit({ page, removed: before.filter((s) => !afterIds.has(s.id)), added: after.filter((s) => !beforeIds.has(s.id)) });
      redraw();
    }
  };

  const drawing = tool !== 'none';
  return (
    <>
      <canvas ref={base} className="pointer-events-none absolute inset-0" style={{ width: cssW, height: cssH }} />
      <canvas
        ref={live}
        className="absolute inset-0"
        style={{ width: cssW, height: cssH, pointerEvents: drawing ? 'auto' : 'none', cursor: drawing ? 'crosshair' : undefined, touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        data-ink-page={page}
      />
    </>
  );
}
