/**
 * Full local backup: one .zip with every PDF, annotation, folder, practice session, history
 * entry and the settings. Restoring merges into the current library (nothing is deleted;
 * annotations are merged stroke by stroke), so it is safe on a device that already has data.
 */
import { strToU8, strFromU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { db, kvGet, kvSet, type StoreName } from '@/lib/db';
import { localChanged } from '@/lib/events';
import { closePdf, openPdf, thumbnail } from '@/lib/pdf';
import type { PageInk } from '@/lib/types';
import { mergeInk } from './merge';

const FORMAT = 'classico-backup';
const STORES: StoreName[] = ['folders', 'docs', 'ink', 'sessions', 'logs'];
type Rec = { id: string; updatedAt: number; rev: number; dirty: boolean; deleted?: boolean };

export async function createBackup(): Promise<Blob> {
  const d = await db();
  const records: Record<string, unknown[]> = {};
  for (const s of STORES) records[s] = ((await d.getAll(s)) as unknown as Rec[]).filter((r) => !r.deleted);
  const fileIds = new Set((records.docs as { fileId: string }[]).map((x) => x.fileId));
  const zip: Zippable = {};
  for (const id of fileIds) {
    const f = await d.get('files', id);
    // PDFs are already compressed: store them as they are.
    if (f) zip[`files/${id}.pdf`] = [new Uint8Array(await f.blob.arrayBuffer()), { level: 0 }];
  }
  const manifest = { format: FORMAT, version: 1, createdAt: Date.now(), records, settings: await kvGet('settings') };
  zip['manifest.json'] = strToU8(JSON.stringify(manifest));
  const out = zipSync(zip);
  await kvSet('backup.last', Date.now());
  return new Blob([out as BlobPart], { type: 'application/zip' });
}

export interface RestoreResult { docs: number; folders: number; sessions: number; annotations: number }

export async function restoreBackup(file: Blob): Promise<RestoreResult> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const m = files['manifest.json'];
  if (!m) throw new Error('not a Classico backup');
  const manifest = JSON.parse(strFromU8(m)) as { format: string; records: Record<string, Rec[]> };
  if (manifest.format !== FORMAT) throw new Error('not a Classico backup');
  const d = await db();
  const res: RestoreResult = { docs: 0, folders: 0, sessions: 0, annotations: 0 };
  for (const s of STORES) {
    for (const rec of manifest.records[s] ?? []) {
      const local = (await d.get(s, rec.id)) as unknown as Rec | undefined;
      let next: Rec | null = null;
      if (s === 'ink' && local && !local.deleted) {
        next = { ...local, ...mergeInk(local as unknown as PageInk, rec as unknown as PageInk), dirty: true, updatedAt: Date.now() };
      } else if (!local || local.deleted || local.updatedAt <= rec.updatedAt) {
        next = { ...rec, rev: local?.rev ?? 0, dirty: true, deleted: false };
      }
      if (!next) continue;
      await d.put(s, next as never);
      if (s === 'docs') res.docs++;
      if (s === 'folders') res.folders++;
      if (s === 'sessions') res.sessions++;
      if (s === 'ink') res.annotations++;
    }
  }
  for (const [path, bytes] of Object.entries(files)) {
    const mm = path.match(/^files\/(.+)\.pdf$/);
    if (!mm) continue;
    const id = mm[1];
    if (await d.get('files', id)) continue;
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
    await d.put('files', { id, blob, size: blob.size, uploaded: false });
    try {
      const pdf = await openPdf(bytes);
      const th = await thumbnail(pdf);
      await closePdf(pdf);
      if (th) await d.put('thumbs', { id, blob: th });
    } catch { /* thumbnail optional */ }
  }
  localChanged();
  return res;
}

export const lastBackupAt = () => kvGet<number>('backup.last');
