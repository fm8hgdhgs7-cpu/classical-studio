import type { Doc, Folder } from '@/lib/types';
import type { SortMode } from '@/store/settings';
import { fold } from '@/lib/format';

export const liveFolders = (fs: Folder[]) => fs.filter((f) => !f.deleted);
export const liveDocs = (ds: Doc[]) => ds.filter((d) => !d.deleted);

const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function sortFolders(fs: Folder[], sort: SortMode) {
  return [...fs].sort(sort === 'manual' ? (a, b) => a.order - b.order : (a, b) => coll.compare(a.name, b.name));
}

/** Manual order by default; the other orders only when the user picks them. */
export function sortDocs(ds: Doc[], sort: SortMode) {
  const by: Record<SortMode, (a: Doc, b: Doc) => number> = {
    manual: (a, b) => a.order - b.order,
    name: (a, b) => coll.compare(a.name, b.name),
    composer: (a, b) => coll.compare(a.composer || '￿', b.composer || '￿') || coll.compare(a.name, b.name),
    added: (a, b) => b.createdAt - a.createdAt,
    opened: (a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0),
  };
  return [...ds].sort(by[sort]);
}

/** "Repertoire › Mozart" */
export function folderPath(folders: Folder[], id: string | null): Folder[] {
  const out: Folder[] = [];
  let cur = id ? folders.find((f) => f.id === id) : undefined;
  for (let guard = 0; cur && guard < 50; guard++) {
    out.unshift(cur);
    cur = cur.parentId ? folders.find((f) => f.id === cur!.parentId) : undefined;
  }
  return out;
}

export interface SearchHit { kind: 'doc' | 'folder'; id: string; score: number }

/**
 * Library search: composer, title, document name, keywords and folder names.
 * Every word of the query must match somewhere (accent- and case-insensitive).
 */
export function search(query: string, docs: Doc[], folders: Folder[], field: 'all' | 'composer' | 'title' | 'folder' = 'all'): SearchHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const fmap = new Map(folders.map((f) => [f.id, f]));
  const hits: SearchHit[] = [];
  for (const d of docs) {
    const folderNames = folderPath(folders, d.folderId).map((f) => f.name).join(' ');
    const parts: Record<string, string> = {
      composer: fold(d.composer),
      title: fold(`${d.title} ${d.name}`),
      keywords: fold(d.keywords.join(' ')),
      folder: fold(folderNames),
    };
    const hay = field === 'all' ? Object.values(parts).join(' \n ') : field === 'title' ? `${parts.title} ${parts.keywords}` : parts[field];
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    for (const w of words) {
      if (parts.composer.startsWith(w) || parts.composer.includes(` ${w}`)) score += 4;
      if (parts.title.startsWith(w) || parts.title.includes(` ${w}`)) score += 3;
      if (parts.keywords.includes(w)) score += 2;
      if (parts.folder.includes(w)) score += 1;
    }
    hits.push({ kind: 'doc', id: d.id, score });
  }
  if (field === 'all' || field === 'folder') {
    for (const f of fmap.values()) {
      const n = fold(f.name);
      if (words.every((w) => n.includes(w))) hits.push({ kind: 'folder', id: f.id, score: 5 });
    }
  }
  return hits.sort((a, b) => b.score - a.score);
}
