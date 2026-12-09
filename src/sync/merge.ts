/**
 * Conflict handling. Annotations are merged stroke by stroke (nothing written on either device
 * is lost; an erase on either side is respected). Other records: the most recent edit wins and
 * the other version is kept in the "conflicts" list, where the user can restore it.
 */
import type { PageInk, Stroke } from '@/lib/types';

export function mergeInk(local: Pick<PageInk, 'strokes' | 'removed'>, remote: Pick<PageInk, 'strokes' | 'removed'>): { strokes: Stroke[]; removed: string[] } {
  const removed = new Set([...(local.removed ?? []), ...(remote.removed ?? [])]);
  const seen = new Set<string>();
  const strokes: Stroke[] = [];
  for (const s of [...remote.strokes, ...local.strokes]) {
    if (removed.has(s.id) || seen.has(s.id)) continue;
    seen.add(s.id);
    strokes.push(s);
  }
  return { strokes, removed: [...removed] };
}

export interface Versioned { updatedAt: number; deleted?: boolean }

/** Which side wins an edit/edit conflict on an ordinary record. */
export function pickWinner<T extends Versioned>(local: T, remote: T): 'local' | 'remote' {
  // Deleting is never automatic over a newer edit: the newest change wins.
  return local.updatedAt >= remote.updatedAt ? 'local' : 'remote';
}
