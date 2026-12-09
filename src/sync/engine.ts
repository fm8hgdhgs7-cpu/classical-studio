/**
 * Sync engine: IndexedDB ⇄ cloud.
 *  1. pull everything changed on the server since the last pull (server sequence numbers,
 *     immune to device clock differences);
 *  2. push local changes, each based on the server revision it was edited from; a stale write
 *     is refused by the server and resolved here (never a blind overwrite);
 *  3. upload new PDFs and download PDFs that only exist in the cloud, so the whole library
 *     stays available offline.
 * Pure orchestration over a CloudAdapter: tested with an in-memory backend (tests/sync.test.ts).
 */
import { db, kvGet, kvSet, type StoreName } from '@/lib/db';
import type { PageInk, SyncEntity } from '@/lib/types';
import type { CloudAdapter, RemoteRow } from './cloud';
import { mergeInk, pickWinner } from './merge';

const ENTITIES: SyncEntity[] = ['folders', 'docs', 'sessions', 'logs', 'ink'];
type Rec = { id: string; rev: number; dirty: boolean; updatedAt: number; deleted?: boolean } & Record<string, unknown>;

/** Fields that never leave the device. */
const LOCAL_ONLY: Record<string, string[]> = { docs: ['lastOpenedAt', 'lastPage'] };

function toData(entity: SyncEntity, r: Rec): Record<string, unknown> {
  const { rev: _r, dirty: _d, ...rest } = r;
  for (const k of LOCAL_ONLY[entity] ?? []) delete rest[k];
  return rest;
}

/** Content comparison, ignoring bookkeeping fields. */
function sameContent(entity: SyncEntity, a: Rec, b: Rec) {
  const strip = (r: Rec) => { const d = toData(entity, r); delete d.updatedAt; return JSON.stringify(d, Object.keys(d).sort()); };
  return strip(a) === strip(b);
}

export interface SyncResult { pulled: number; pushed: number; conflicts: number; downloaded: number }
export interface EngineOptions { onFileDownloaded?: (fileId: string, blob: Blob) => Promise<void> }

export async function syncOnce(cloud: CloudAdapter, opts: EngineOptions = {}): Promise<SyncResult> {
  const d = await db();
  const uid = cloud.userId();
  const seqKey = `sync.seq.${uid}`;
  const result: SyncResult = { pulled: 0, pushed: 0, conflicts: 0, downloaded: 0 };

  const get = (e: SyncEntity, id: string) => d.get(e as StoreName, id) as Promise<Rec | undefined>;
  const put = (e: SyncEntity, r: Rec) => d.put(e as StoreName, r as never);

  async function resolve(entity: SyncEntity, local: Rec, remote: Rec) {
    if (entity === 'ink') {
      const m = mergeInk(local as unknown as PageInk, remote as unknown as PageInk);
      await put(entity, { ...local, ...m, rev: remote.rev, dirty: true, updatedAt: Math.max(local.updatedAt, remote.updatedAt) });
      return;
    }
    if (entity === 'logs') {
      // History entries are immutable: only deletion can differ, and deletion wins.
      const deleted = !!(local.deleted || remote.deleted);
      await put(entity, { ...remote, deleted, rev: remote.rev, dirty: deleted && !remote.deleted });
      return;
    }
    if (local.updatedAt === 0) {
      // An untouched first-launch default (see library.load): the account's version simply applies.
      await put(entity, { ...remote, dirty: false });
      return;
    }
    if (sameContent(entity, local, remote)) {
      await put(entity, { ...local, rev: remote.rev, dirty: false });
      return;
    }
    const winner = pickWinner(local, remote);
    const keep = winner === 'local' ? { ...local, rev: remote.rev, dirty: true } : { ...remote, ...pickLocalOnly(entity, local), dirty: false };
    const other = winner === 'local' ? remote : local;
    await put(entity, keep);
    await d.put('conflicts', { id: `${entity}:${local.id}:${Date.now()}`, entity, recordId: local.id, local: keep, remote: other, at: Date.now() });
    result.conflicts++;
  }

  const pickLocalOnly = (entity: SyncEntity, r: Rec) => Object.fromEntries((LOCAL_ONLY[entity] ?? []).map((k) => [k, r[k]]));

  // ---- 1. Pull ----
  const since = (await kvGet<number>(seqKey)) ?? 0;
  const { rows, maxSeq } = await cloud.pull(since);
  for (const row of rows as RemoteRow[]) {
    const remote = { ...row.data, id: row.id, rev: row.rev, deleted: row.deleted, dirty: false } as Rec;
    const local = await get(row.entity, row.id);
    if (!local) {
      await put(row.entity, row.entity === 'docs' ? { ...remote, lastOpenedAt: null, lastPage: 1 } : remote);
      result.pulled++;
      continue;
    }
    if (local.rev >= row.rev) continue; // already known (e.g. our own write)
    if (!local.dirty) { await put(row.entity, { ...remote, ...pickLocalOnly(row.entity, local) }); result.pulled++; continue; }
    await resolve(row.entity, local, remote);
    result.pulled++;
  }
  await kvSet(seqKey, maxSeq);

  // ---- 2. Push ----
  for (const entity of ENTITIES) {
    const dirty = ((await d.getAll(entity as StoreName)) as unknown as Rec[]).filter((r) => r.dirty);
    for (let rec of dirty) {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (entity === 'docs' && !rec.deleted) await uploadFileOf(rec.fileId as string);
        const res = await cloud.push(entity, rec.id, toData(entity, rec), rec.rev, !!rec.deleted);
        if (res.ok) {
          const cur = await get(entity, rec.id);
          // Only mark clean if nothing changed locally while the request was in flight.
          if (cur && cur.updatedAt === rec.updatedAt) await put(entity, { ...cur, rev: res.rev, dirty: false });
          else if (cur) await put(entity, { ...cur, rev: res.rev });
          result.pushed++;
          break;
        }
        const remote = { ...res.data, id: rec.id, rev: res.rev, deleted: res.deleted, dirty: false } as Rec;
        await resolve(entity, rec, remote);
        const after = await get(entity, rec.id);
        if (!after?.dirty) break;
        rec = after;
      }
    }
  }

  // ---- 3. Files ----
  async function uploadFileOf(fileId: string) {
    const f = await d.get('files', fileId);
    if (!f || f.uploaded) return;
    await cloud.uploadFile(fileId, f.blob);
    await d.put('files', { ...f, uploaded: true });
  }
  const docs = (await d.getAll('docs')).filter((x) => !x.deleted);
  const have = new Set(await d.getAllKeys('files'));
  for (const fileId of new Set(docs.map((x) => x.fileId))) {
    if (have.has(fileId)) continue;
    try {
      const blob = await cloud.downloadFile(fileId);
      await d.put('files', { id: fileId, blob, size: blob.size, uploaded: true });
      await opts.onFileDownloaded?.(fileId, blob);
      result.downloaded++;
    } catch (e) {
      console.warn('Download failed', fileId, e);
    }
  }
  return result;
}

/** Number of local changes waiting to be uploaded. */
export async function pendingCount() {
  const d = await db();
  let n = 0;
  for (const e of ENTITIES) n += ((await d.getAll(e as StoreName)) as unknown as Rec[]).filter((r) => r.dirty).length;
  return n;
}
