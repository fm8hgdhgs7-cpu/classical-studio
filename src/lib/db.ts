/**
 * Local persistence (IndexedDB). This is the source of truth: the app works entirely from it,
 * and the cloud sync only mirrors it.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Doc, Folder, PageInk, PracticeLog, PracticeSession } from './types';

export interface FileRecord { id: string; blob: Blob; size: number; uploaded: boolean }
export interface ThumbRecord { id: string; blob: Blob }
export interface Conflict { id: string; entity: string; recordId: string; local: unknown; remote: unknown; at: number }

interface ClassicoDB extends DBSchema {
  folders: { key: string; value: Folder };
  docs: { key: string; value: Doc; indexes: { byFile: string } };
  files: { key: string; value: FileRecord };
  thumbs: { key: string; value: ThumbRecord };
  ink: { key: string; value: PageInk; indexes: { byDoc: string } };
  sessions: { key: string; value: PracticeSession };
  logs: { key: string; value: PracticeLog };
  kv: { key: string; value: unknown };
  conflicts: { key: string; value: Conflict };
}

export type StoreName = 'folders' | 'docs' | 'ink' | 'sessions' | 'logs';

let dbp: Promise<IDBPDatabase<ClassicoDB>> | null = null;

export function db() {
  dbp ??= openDB<ClassicoDB>('classico', 1, {
    upgrade(d) {
      d.createObjectStore('folders', { keyPath: 'id' });
      d.createObjectStore('docs', { keyPath: 'id' }).createIndex('byFile', 'fileId');
      d.createObjectStore('files', { keyPath: 'id' });
      d.createObjectStore('thumbs', { keyPath: 'id' });
      d.createObjectStore('ink', { keyPath: 'id' }).createIndex('byDoc', 'docId');
      d.createObjectStore('sessions', { keyPath: 'id' });
      d.createObjectStore('logs', { keyPath: 'id' });
      d.createObjectStore('kv');
      d.createObjectStore('conflicts', { keyPath: 'id' });
    },
  });
  return dbp;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}
export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key);
}

/** Ask the browser not to evict our data (Safari honours this for Home Screen apps). */
export async function requestPersistence() {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

/** Tests only: forget the cached connection (to simulate a second device). */
export function _resetDbForTests() { dbp = null; }
