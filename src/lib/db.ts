/**
 * IndexedDB persistence layer.
 *  - projects: full project documents (small JSON)
 *  - assets:   media metadata
 *  - blobs:    original imported files (kept untouched, never re-encoded)
 *  - peaks:    pre-computed waveform overview data
 *  - kv:       settings
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { MediaAsset, Peaks, Project } from '@/types/project';

interface StudioDB extends DBSchema {
  projects: { key: string; value: Project; indexes: { updatedAt: number } };
  assets: { key: string; value: MediaAsset };
  blobs: { key: string; value: Blob };
  peaks: { key: string; value: Peaks };
  kv: { key: string; value: unknown };
}

let dbPromise: Promise<IDBPDatabase<StudioDB>> | null = null;

export function db() {
  if (!dbPromise) {
    dbPromise = openDB<StudioDB>('classical-studio', 1, {
      upgrade(d) {
        const p = d.createObjectStore('projects', { keyPath: 'id' });
        p.createIndex('updatedAt', 'updatedAt');
        d.createObjectStore('assets', { keyPath: 'id' });
        d.createObjectStore('blobs');
        d.createObjectStore('peaks', { keyPath: 'assetId' });
        d.createObjectStore('kv');
      },
      blocking() {
        // Another tab upgraded the schema – close so it can proceed.
        dbPromise?.then((x) => x.close());
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}

export const ProjectsDB = {
  async list(): Promise<Project[]> {
    const all = await (await db()).getAll('projects');
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async get(id: string) { return (await db()).get('projects', id); },
  async put(p: Project) { await (await db()).put('projects', p); },
  async delete(id: string) {
    await (await db()).delete('projects', id);
    await collectGarbage();
  },
};

export const AssetsDB = {
  async get(id: string) { return (await db()).get('assets', id); },
  async getMany(ids: string[]) {
    const d = await db();
    const res = await Promise.all(ids.map((id) => d.get('assets', id)));
    return res.filter(Boolean) as MediaAsset[];
  },
  async put(a: MediaAsset, blob: Blob) {
    const d = await db();
    const tx = d.transaction(['assets', 'blobs'], 'readwrite');
    await Promise.all([tx.objectStore('blobs').put(blob, a.id), tx.objectStore('assets').put(a), tx.done]);
  },
  async update(a: MediaAsset) { await (await db()).put('assets', a); },
  async blob(id: string) { return (await db()).get('blobs', id); },
  async peaks(id: string) { return (await db()).get('peaks', id); },
  async putPeaks(p: Peaks) { await (await db()).put('peaks', p); },
};

export const KV = {
  async get<T>(k: string): Promise<T | undefined> { return (await (await db()).get('kv', k)) as T | undefined; },
  async set(k: string, v: unknown) { await (await db()).put('kv', v, k); },
};

/** Deletes media that is no longer referenced by any project. Returns freed bytes. */
export async function collectGarbage(): Promise<number> {
  const d = await db();
  const projects = await d.getAll('projects');
  const used = new Set(projects.flatMap((p) => p.assetIds));
  const assets = await d.getAll('assets');
  let freed = 0;
  for (const a of assets) {
    if (used.has(a.id)) continue;
    freed += a.size;
    const tx = d.transaction(['assets', 'blobs', 'peaks'], 'readwrite');
    await Promise.all([
      tx.objectStore('assets').delete(a.id),
      tx.objectStore('blobs').delete(a.id),
      tx.objectStore('peaks').delete(a.id),
      tx.done,
    ]);
  }
  return freed;
}

export async function storageEstimate() {
  if (!navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted };
}

export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
