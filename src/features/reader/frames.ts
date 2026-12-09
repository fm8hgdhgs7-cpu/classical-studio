/**
 * Reading sequence. A "frame" is what is on screen at once: one segment (single / split mode)
 * or two segments side by side (two-page mode). A segment is a vertical slice of a page,
 * expressed as fractions of the page height, so the original PDF is never modified.
 */
import type { ViewMode } from '@/lib/types';

export interface Segment { page: number; y0: number; y1: number }
export type Frame = Segment[];

/** Split configuration: page → position of the dividing line (fraction of the height). */
export type SplitMap = Record<number, number>;

export function buildFrames(pageCount: number, mode: ViewMode, split: SplitMap, range?: { from: number; to: number } | null): Frame[] {
  const from = Math.max(1, range?.from ?? 1);
  const to = Math.min(pageCount, range?.to ?? pageCount);
  const frames: Frame[] = [];
  if (mode === 'double') {
    for (let p = from; p <= to; p += 2) {
      frames.push(p + 1 <= to ? [{ page: p, y0: 0, y1: 1 }, { page: p + 1, y0: 0, y1: 1 }] : [{ page: p, y0: 0, y1: 1 }]);
    }
    return frames;
  }
  for (let p = from; p <= to; p++) {
    const r = mode === 'split' ? split[p] : undefined;
    if (r != null && r > 0 && r < 1) {
      frames.push([{ page: p, y0: 0, y1: r }]);
      frames.push([{ page: p, y0: r, y1: 1 }]);
    } else frames.push([{ page: p, y0: 0, y1: 1 }]);
  }
  return frames;
}

/** Index of the first frame showing `page` (or the closest one). */
export function frameOfPage(frames: Frame[], page: number) {
  const i = frames.findIndex((f) => f.some((s) => s.page >= page));
  return i < 0 ? Math.max(0, frames.length - 1) : i;
}

export const frameKey = (f: Frame) => f.map((s) => `${s.page}:${s.y0.toFixed(3)}`).join('|');

/** Apply a dividing line to a set of pages. */
export function applySplit(split: SplitMap, pages: number[], ratio: number): SplitMap {
  const next = { ...split };
  for (const p of pages) next[p] = ratio;
  return next;
}

export function clearSplit(split: SplitMap, pages: number[] | 'all'): SplitMap {
  if (pages === 'all') return {};
  const next = { ...split };
  for (const p of pages) delete next[p];
  return next;
}
