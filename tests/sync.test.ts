import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, beforeEach } from 'vitest';
import { db, _resetDbForTests } from '@/lib/db';
import { syncOnce } from '@/sync/engine';
import type { CloudAdapter, PushResult, RemoteRow } from '@/sync/cloud';
import type { Doc, Folder, PageInk, Stroke, SyncEntity } from '@/lib/types';

/** In-memory backend with the same semantics as supabase/schema.sql (classico_push). */
function memoryCloud() {
  const rows = new Map<string, RemoteRow>();
  const files = new Map<string, Blob>();
  let seq = 0;
  const adapter: CloudAdapter = {
    userId: () => 'u1',
    async push(entity: SyncEntity, id: string, data: Record<string, unknown>, baseRev: number, deleted: boolean): Promise<PushResult> {
      const key = `${entity}:${id}`;
      const cur = rows.get(key);
      if (!cur) { rows.set(key, { entity, id, data, rev: 1, deleted, seq: ++seq }); return { ok: true, rev: 1 }; }
      if (cur.rev !== baseRev) return { ok: false, rev: cur.rev, data: cur.data, deleted: cur.deleted };
      rows.set(key, { entity, id, data, rev: cur.rev + 1, deleted, seq: ++seq });
      return { ok: true, rev: cur.rev + 1 };
    },
    async pull(since: number) {
      const out = [...rows.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq);
      return { rows: out, maxSeq: Math.max(since, ...out.map((r) => r.seq)) };
    },
    async uploadFile(id, blob) { files.set(id, blob); },
    async downloadFile(id) { const b = files.get(id); if (!b) throw new Error('404'); return b; },
  };
  return { adapter, rows, files };
}

const devices = new Map<string, IDBFactory>();
function device(name: string) {
  if (!devices.has(name)) devices.set(name, new IDBFactory());
  (globalThis as { indexedDB: IDBFactory }).indexedDB = devices.get(name)!;
  _resetDbForTests();
}

const now = () => Date.now();
const folder = (id: string, name: string): Folder => ({ id, name, parentId: null, color: 'lightblue', emoji: null, order: 0, createdAt: now(), updatedAt: now(), rev: 0, dirty: true });
const stroke = (id: string): Stroke => ({ id, tool: 'pen', color: 'blue', size: 1.6, pts: [1, 2, 0.5, 3, 4, 0.6], pressure: true });

beforeEach(() => devices.clear());

describe('sync engine', () => {
  it('first-launch default folders on two devices do not duplicate; a renamed default is kept', async () => {
    const cloud = memoryCloud();
    const def = (id: string, name: string): Folder => ({ ...folder(id, name), updatedAt: 0 });
    device('A');
    const a = await db();
    await a.put('folders', def('default-technical', 'Technical Studies'));
    await a.put('folders', { ...def('default-orchestra', 'Orchestra'), name: 'Orchestra excerpts', updatedAt: now() });
    await syncOnce(cloud.adapter);
    device('B');
    const b = await db();
    await b.put('folders', def('default-technical', 'Studi tecnici'));
    await b.put('folders', def('default-orchestra', 'Orchestra'));
    const r = await syncOnce(cloud.adapter);
    expect(r.conflicts).toBe(0);
    const names = (await b.getAll('folders')).map((f) => f.name).sort();
    expect(names).toEqual(['Orchestra excerpts', 'Technical Studies']);
  });

  it('uploads a library from device A and restores it on device B (new device / reinstall)', async () => {
    const cloud = memoryCloud();
    device('A');
    const d = await db();
    await d.put('folders', folder('f1', 'Repertoire'));
    const doc: Doc = { id: 'd1', name: 'Mozart - Concerto 4', title: 'Concerto 4', composer: 'Mozart', keywords: [], folderId: 'f1', order: 0, fileId: 'file1', size: 3, pageCount: 2, favorite: true, createdAt: now(), updatedAt: now(), lastOpenedAt: now(), lastPage: 2, rev: 0, dirty: true };
    await d.put('docs', doc);
    await d.put('files', { id: 'file1', blob: new Blob(['pdf']), size: 3, uploaded: false });
    await d.put('ink', { id: 'd1:1', docId: 'd1', page: 1, strokes: [stroke('s1')], removed: [], rev: 0, dirty: true, updatedAt: now() } as PageInk);
    const r = await syncOnce(cloud.adapter);
    expect(r.pushed).toBe(3);
    expect(cloud.files.has('file1')).toBe(true);
    expect((await d.get('docs', 'd1'))!.dirty).toBe(false);

    device('B');
    let downloaded = '';
    const r2 = await syncOnce(cloud.adapter, { onFileDownloaded: async (id) => { downloaded = id; } });
    expect(r2.pulled).toBe(3);
    expect(downloaded).toBe('file1');
    const b = await db();
    expect((await b.get('folders', 'f1'))!.name).toBe('Repertoire');
    const docB = (await b.get('docs', 'd1'))!;
    expect(docB.composer).toBe('Mozart');
    expect(docB.lastOpenedAt).toBeNull(); // local-only field not synced
    expect((await b.get('ink', 'd1:1'))!.strokes[0].id).toBe('s1');
    expect(await b.get('files', 'file1')).toBeTruthy();
  });

  it('annotations written offline on two devices are merged, never overwritten', async () => {
    const cloud = memoryCloud();
    device('A');
    await (await db()).put('ink', { id: 'd1:1', docId: 'd1', page: 1, strokes: [stroke('base')], removed: [], rev: 0, dirty: true, updatedAt: now() } as PageInk);
    await syncOnce(cloud.adapter);
    device('B');
    await syncOnce(cloud.adapter);

    // Both edit offline.
    device('A');
    let a = (await (await db()).get('ink', 'd1:1'))!;
    await (await db()).put('ink', { ...a, strokes: [...a.strokes, stroke('fromA')], dirty: true, updatedAt: now() });
    device('B');
    const b = (await (await db()).get('ink', 'd1:1'))!;
    await (await db()).put('ink', { ...b, strokes: [stroke('fromB')], removed: ['base'], dirty: true, updatedAt: now() });

    device('A'); await syncOnce(cloud.adapter);
    device('B'); const r = await syncOnce(cloud.adapter);
    expect(r.conflicts).toBe(0);
    const merged = (await (await db()).get('ink', 'd1:1'))!;
    expect(merged.strokes.map((s) => s.id).sort()).toEqual(['fromA', 'fromB']);
    device('A'); await syncOnce(cloud.adapter);
    a = (await (await db()).get('ink', 'd1:1'))!;
    expect(a.strokes.map((s) => s.id).sort()).toEqual(['fromA', 'fromB']);
  });

  it('conflicting folder edits: newest wins and the other version is kept for the user', async () => {
    const cloud = memoryCloud();
    device('A');
    await (await db()).put('folders', folder('f1', 'Orchestra'));
    await syncOnce(cloud.adapter);
    device('B'); await syncOnce(cloud.adapter);

    device('A');
    const fa = (await (await db()).get('folders', 'f1'))!;
    await (await db()).put('folders', { ...fa, name: 'Orchestra (A)', dirty: true, updatedAt: 1000 });
    await syncOnce(cloud.adapter);

    device('B');
    const fb = (await (await db()).get('folders', 'f1'))!;
    await (await db()).put('folders', { ...fb, name: 'Orchestra (B, newer)', dirty: true, updatedAt: 2000 });
    const r = await syncOnce(cloud.adapter);
    expect(r.conflicts).toBe(1);
    const d = await db();
    expect((await d.get('folders', 'f1'))!.name).toBe('Orchestra (B, newer)');
    const conflicts = await d.getAll('conflicts');
    expect((conflicts[0].remote as Folder).name).toBe('Orchestra (A)');
    expect(cloud.rows.get('folders:f1')!.data.name).toBe('Orchestra (B, newer)');
  });

  it('a local edit made during the upload stays pending', async () => {
    const cloud = memoryCloud();
    device('A');
    const d = await db();
    await d.put('folders', folder('f1', 'One'));
    const orig = cloud.adapter.push;
    cloud.adapter.push = async (...args) => {
      const f = (await d.get('folders', 'f1'))!;
      await d.put('folders', { ...f, name: 'Two', updatedAt: f.updatedAt + 1, dirty: true });
      return orig(...args);
    };
    await syncOnce(cloud.adapter);
    expect((await d.get('folders', 'f1'))!.dirty).toBe(true);
  });
});
