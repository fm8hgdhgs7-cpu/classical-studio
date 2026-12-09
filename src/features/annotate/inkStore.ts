/**
 * Annotation layer of the open document. Every change is written to IndexedDB as soon as the
 * stroke ends (ordered write queue), so closing the app, reloading or restarting the iPad
 * never loses ink. Undo/redo works across all pages of the document.
 */
import { create } from 'zustand';
import { db } from '@/lib/db';
import { localChanged } from '@/lib/events';
import type { PageInk, Stroke } from '@/lib/types';

interface Change { page: number; removed: Stroke[]; added: Stroke[] }

interface InkState {
  docId: string | null;
  pages: Record<number, Stroke[]>;
  /** Increments on every change (cheap subscription for canvases). */
  version: number;
  undoStack: Change[];
  redoStack: Change[];
  load: (docId: string) => Promise<void>;
  unload: () => void;
  /** Apply a change (new stroke, erase…) and record it for undo. */
  commit: (c: Change) => void;
  undo: () => void;
  redo: () => void;
}

let queue: Promise<unknown> = Promise.resolve();
/** Resolves once every pending annotation write has reached IndexedDB. */
export const inkFlushed = () => queue;

async function persist(docId: string, page: number, strokes: Stroke[], removedIds: string[], addedIds: string[]) {
  const d = await db();
  const id = `${docId}:${page}`;
  const tx = d.transaction('ink', 'readwrite');
  const prev = await tx.store.get(id);
  const removed = new Set(prev?.removed ?? []);
  removedIds.forEach((x) => removed.add(x));
  addedIds.forEach((x) => removed.delete(x));
  const rec: PageInk = {
    id, docId, page, strokes, removed: [...removed],
    rev: prev?.rev ?? 0, dirty: true, updatedAt: Date.now(), deleted: false,
  };
  await tx.store.put(rec);
  await tx.done;
  localChanged();
}

export const useInk = create<InkState>((set, get) => {
  function apply(c: Change, inverse: boolean) {
    const { docId, pages } = get();
    if (!docId) return;
    const removed = inverse ? c.added : c.removed;
    const added = inverse ? c.removed : c.added;
    const rm = new Set(removed.map((s) => s.id));
    const next = [...(pages[c.page] ?? []).filter((s) => !rm.has(s.id)), ...added];
    set((s) => ({ pages: { ...s.pages, [c.page]: next }, version: s.version + 1 }));
    queue = queue.then(() => persist(docId, c.page, next, [...rm], added.map((s) => s.id))).catch((e) => console.error('Ink save failed', e));
  }
  return {
    docId: null,
    pages: {},
    version: 0,
    undoStack: [],
    redoStack: [],
    async load(docId) {
      await queue;
      const recs = await (await db()).getAllFromIndex('ink', 'byDoc', docId);
      const pages: Record<number, Stroke[]> = {};
      for (const r of recs) if (!r.deleted) pages[r.page] = r.strokes;
      set({ docId, pages, version: get().version + 1, undoStack: [], redoStack: [] });
    },
    unload() {
      set({ docId: null, pages: {}, undoStack: [], redoStack: [] });
    },
    commit(c) {
      if (!c.added.length && !c.removed.length) return;
      apply(c, false);
      set((s) => ({ undoStack: [...s.undoStack.slice(-299), c], redoStack: [] }));
    },
    undo() {
      const c = get().undoStack.at(-1);
      if (!c) return;
      apply(c, true);
      set((s) => ({ undoStack: s.undoStack.slice(0, -1), redoStack: [...s.redoStack, c] }));
    },
    redo() {
      const c = get().redoStack.at(-1);
      if (!c) return;
      apply(c, false);
      set((s) => ({ redoStack: s.redoStack.slice(0, -1), undoStack: [...s.undoStack, c] }));
    },
  };
});

/** All annotation pages of a document, straight from storage (export, backup). */
export async function readDocInk(docId: string) {
  await queue;
  const recs = await (await db()).getAllFromIndex('ink', 'byDoc', docId);
  return recs.filter((r) => !r.deleted && r.strokes.length);
}
