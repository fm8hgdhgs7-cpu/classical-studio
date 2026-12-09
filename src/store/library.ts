import { create } from 'zustand';
import { db } from '@/lib/db';
import { uid } from '@/lib/id';
import { closePdf, openPdf, pdfInfo, thumbnail } from '@/lib/pdf';
import { localChanged } from '@/lib/events';
import type { Doc, Folder, FolderColor } from '@/lib/types';
import { tr } from '@/i18n';

interface LibraryState {
  loaded: boolean;
  folders: Folder[];
  docs: Doc[];
  load: () => Promise<void>;
  /** Re-read everything from IndexedDB (after a sync or a restore). */
  reload: () => Promise<void>;
  createFolder: (p: { name: string; parentId: string | null; color?: FolderColor; emoji?: string | null }) => Promise<Folder>;
  updateFolder: (id: string, patch: Partial<Pick<Folder, 'name' | 'color' | 'emoji'>>) => Promise<void>;
  moveFolder: (id: string, parentId: string | null) => Promise<boolean>;
  deleteFolder: (id: string) => Promise<() => Promise<void>>;
  reorderFolders: (orderedIds: string[]) => Promise<void>;
  importFiles: (files: File[], folderId: string | null) => Promise<{ imported: Doc[]; failed: string[] }>;
  updateDoc: (id: string, patch: Partial<Pick<Doc, 'name' | 'title' | 'composer' | 'keywords' | 'favorite'>>) => Promise<void>;
  moveDocs: (ids: string[], folderId: string | null) => Promise<void>;
  duplicateDoc: (id: string) => Promise<Doc | null>;
  deleteDocs: (ids: string[]) => Promise<() => Promise<void>>;
  reorderDocs: (orderedIds: string[]) => Promise<void>;
  markOpened: (id: string) => Promise<void>;
  setLastPage: (id: string, page: number) => Promise<void>;
}

const now = () => Date.now();
const live = <T extends { deleted?: boolean }>(xs: T[]) => xs.filter((x) => !x.deleted);

export const DEFAULT_FOLDERS = ['folder.technical', 'folder.repertoire', 'folder.auditions', 'folder.orchestra'] as const;

export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** "Mozart - Concerto K 447" → composer + title, when the file name follows that convention. */
export function guessFromName(name: string) {
  const m = name.match(/^\s*([^-–—_]{2,40}?)\s*[-–—]\s*(.+)$/);
  return m ? { composer: m[1].trim(), title: m[2].trim() } : { composer: '', title: name };
}

export const useLibrary = create<LibraryState>((set, get) => {
  async function putFolders(fs: Folder[]) {
    const tx = (await db()).transaction('folders', 'readwrite');
    await Promise.all([...fs.map((f) => tx.store.put(f)), tx.done]);
    const map = new Map(fs.map((f) => [f.id, f]));
    set((s) => ({ folders: [...s.folders.map((f) => map.get(f.id) ?? f), ...fs.filter((f) => !s.folders.some((x) => x.id === f.id))] }));
    localChanged();
  }
  async function putDocs(ds: Doc[]) {
    const tx = (await db()).transaction('docs', 'readwrite');
    await Promise.all([...ds.map((d) => tx.store.put(d)), tx.done]);
    const map = new Map(ds.map((d) => [d.id, d]));
    set((s) => ({ docs: [...s.docs.map((d) => map.get(d.id) ?? d), ...ds.filter((d) => !s.docs.some((x) => x.id === d.id))] }));
    localChanged();
  }
  function touch<T extends { updatedAt: number; dirty: boolean }>(x: T, patch: Partial<NoInfer<T>>): T { return { ...x, ...patch, updatedAt: now(), dirty: true }; }

  /** Ids of a folder and all its descendants. */
  function subtree(id: string): string[] {
    const fs = live(get().folders);
    const out = [id];
    for (let i = 0; i < out.length; i++) out.push(...fs.filter((f) => f.parentId === out[i]).map((f) => f.id));
    return out;
  }

  return {
    loaded: false,
    folders: [],
    docs: [],

    async load() {
      const d = await db();
      let folders = await d.getAll('folders');
      const initialized = await d.get('kv', 'initialized');
      if (!initialized) {
        // First launch: suggested folders (ordinary folders, freely renamed or deleted).
        // Stable ids + updatedAt 0 mean "untouched default": a second device, a cloud
        // pull or a restored backup replaces them instead of adding duplicates.
        const t = now();
        folders = DEFAULT_FOLDERS.map((k, i) => ({
          id: `default-${k.slice(7)}`, name: tr(k), parentId: null, color: 'lightblue' as const, emoji: null, order: i,
          createdAt: t, updatedAt: 0, rev: 0, dirty: true,
        }));
        const tx = d.transaction(['folders', 'kv'], 'readwrite');
        await Promise.all([...folders.map((f) => tx.objectStore('folders').put(f)), tx.objectStore('kv').put(true, 'initialized'), tx.done]);
      }
      const docs = await d.getAll('docs');
      set({ folders, docs, loaded: true });
      void collectGarbage();
    },

    async reload() {
      const d = await db();
      set({ folders: await d.getAll('folders'), docs: await d.getAll('docs') });
    },

    async createFolder({ name, parentId, color = 'lightblue', emoji = null }) {
      const siblings = live(get().folders).filter((f) => f.parentId === parentId);
      const t = now();
      const f: Folder = {
        id: uid(), name: name.trim() || tr('folder.untitled'), parentId, color, emoji,
        order: siblings.length ? Math.max(...siblings.map((s) => s.order)) + 1 : 0,
        createdAt: t, updatedAt: t, rev: 0, dirty: true,
      };
      await putFolders([f]);
      return f;
    },

    async updateFolder(id, patch) {
      const f = get().folders.find((x) => x.id === id);
      if (f) await putFolders([touch(f, patch)]);
    },

    async moveFolder(id, parentId) {
      if (parentId && subtree(id).includes(parentId)) return false; // no cycles
      const f = get().folders.find((x) => x.id === id);
      if (!f || f.parentId === parentId) return false;
      const siblings = live(get().folders).filter((x) => x.parentId === parentId);
      await putFolders([touch(f, { parentId, order: siblings.length ? Math.max(...siblings.map((s) => s.order)) + 1 : 0 })]);
      return true;
    },

    async deleteFolder(id) {
      const ids = new Set(subtree(id));
      const fs = get().folders.filter((f) => ids.has(f.id) && !f.deleted);
      const ds = get().docs.filter((d) => !d.deleted && d.folderId && ids.has(d.folderId));
      await putFolders(fs.map((f) => touch(f, { deleted: true })));
      await putDocs(ds.map((d) => touch(d, { deleted: true })));
      return async () => {
        await putFolders(fs.map((f) => touch(f, { deleted: false })));
        await putDocs(ds.map((d) => touch(d, { deleted: false })));
      };
    },

    async reorderFolders(orderedIds) {
      const fs = orderedIds.map((id) => get().folders.find((f) => f.id === id)).filter(Boolean) as Folder[];
      await putFolders(fs.map((f, i) => (f.order === i ? f : touch(f, { order: i }))));
    },

    async importFiles(files, folderId) {
      const imported: Doc[] = [];
      const failed: string[] = [];
      let order = Math.max(-1, ...live(get().docs).filter((d) => d.folderId === folderId).map((d) => d.order)) + 1;
      for (const file of files) {
        if (!isPdf(file)) { failed.push(file.name); continue; }
        try {
          const buf = await file.arrayBuffer();
          const pdf = await openPdf(buf);
          const [info, thumb] = await Promise.all([pdfInfo(pdf), thumbnail(pdf)]);
          const pageCount = pdf.numPages;
          await closePdf(pdf);
          const name = file.name.replace(/\.pdf$/i, '');
          const guess = guessFromName(name);
          const fileId = uid();
          const t = now();
          const doc: Doc = {
            id: uid(), name, title: info.title || guess.title, composer: info.author || guess.composer, keywords: [],
            folderId, order: order++, fileId, size: buf.byteLength, pageCount, favorite: false,
            createdAt: t, updatedAt: t, lastOpenedAt: null, lastPage: 1, rev: 0, dirty: true,
          };
          const d = await db();
          const tx = d.transaction(['files', 'thumbs'], 'readwrite');
          await Promise.all([
            tx.objectStore('files').put({ id: fileId, blob: new Blob([buf], { type: 'application/pdf' }), size: buf.byteLength, uploaded: false }),
            thumb ? tx.objectStore('thumbs').put({ id: fileId, blob: thumb }) : Promise.resolve(),
            tx.done,
          ]);
          await putDocs([doc]);
          imported.push(doc);
        } catch (e) {
          console.warn('Import failed', file.name, e);
          failed.push(file.name);
        }
      }
      return { imported, failed };
    },

    async updateDoc(id, patch) {
      const d = get().docs.find((x) => x.id === id);
      if (d) await putDocs([touch(d, patch)]);
    },

    async moveDocs(ids, folderId) {
      let order = Math.max(-1, ...live(get().docs).filter((d) => d.folderId === folderId).map((d) => d.order)) + 1;
      const ds = get().docs.filter((d) => ids.includes(d.id) && d.folderId !== folderId);
      await putDocs(ds.map((d) => touch(d, { folderId, order: order++ })));
    },

    async duplicateDoc(id) {
      const src = get().docs.find((x) => x.id === id);
      if (!src) return null;
      const t = now();
      const copy: Doc = { ...src, id: uid(), name: `${src.name} ${tr('doc.copySuffix')}`, order: src.order + 0.5, createdAt: t, updatedAt: t, lastOpenedAt: null, favorite: false, rev: 0, dirty: true, deleted: false };
      // Annotations are duplicated too: the copy starts exactly like the original.
      const d = await db();
      const inks = await d.getAllFromIndex('ink', 'byDoc', src.id);
      const tx = d.transaction('ink', 'readwrite');
      await Promise.all([...inks.filter((p) => !p.deleted).map((p) => tx.store.put({ ...p, id: `${copy.id}:${p.page}`, docId: copy.id, rev: 0, dirty: true, removed: [], updatedAt: t })), tx.done]);
      await putDocs([copy]);
      await get().reorderDocs(live(get().docs).filter((x) => x.folderId === src.folderId).sort((a, b) => a.order - b.order).map((x) => x.id));
      return copy;
    },

    async deleteDocs(ids) {
      const ds = get().docs.filter((d) => ids.includes(d.id) && !d.deleted);
      await putDocs(ds.map((d) => touch(d, { deleted: true })));
      return async () => { await putDocs(ds.map((d) => touch(d, { deleted: false }))); };
    },

    async reorderDocs(orderedIds) {
      const ds = orderedIds.map((id) => get().docs.find((d) => d.id === id)).filter(Boolean) as Doc[];
      await putDocs(ds.map((d, i) => (d.order === i ? d : touch(d, { order: i }))));
    },

    async markOpened(id) {
      const d = get().docs.find((x) => x.id === id);
      // Opening is local information: it doesn't need a sync round-trip of its own.
      if (d) await putDocs([{ ...d, lastOpenedAt: now() }]);
    },

    async setLastPage(id, page) {
      const d = get().docs.find((x) => x.id === id);
      if (d && d.lastPage !== page) await putDocs([{ ...d, lastPage: page }]);
    },
  };
});

let remoteFetch: ((fileId: string) => Promise<Blob | null>) | null = null;
/** Set by the sync layer: fetches a PDF that is only in the cloud (e.g. on a new device). */
export const setRemoteFetch = (fn: typeof remoteFetch) => { remoteFetch = fn; };

/** Original PDF bytes of a document (local first, then the cloud copy). */
export async function getFileBlob(fileId: string) {
  const local = (await (await db()).get('files', fileId))?.blob;
  if (local) return local;
  try { return (await remoteFetch?.(fileId)) ?? null; } catch { return null; }
}

/** Removes stored PDFs that no live document references any more (deletions are undoable until the next launch). */
async function collectGarbage() {
  const d = await db();
  const docs = await d.getAll('docs');
  const used = new Set(docs.filter((x) => !x.deleted).map((x) => x.fileId));
  const keys = await d.getAllKeys('files');
  // A deleted document whose removal has not been uploaded yet keeps its file for the cloud.
  const pending = new Set(docs.filter((x) => x.deleted && x.dirty && x.rev > 0).map((x) => x.fileId));
  for (const k of keys) {
    if (!used.has(k) && !pending.has(k)) {
      await d.delete('files', k);
      await d.delete('thumbs', k);
    }
  }
}
