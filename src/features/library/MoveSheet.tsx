import { useMemo, useState } from 'react';
import { Button, Sheet, cx } from '@/ui/controls';
import { Icon } from '@/ui/Icons';
import { useT, plural } from '@/i18n';
import { useLibrary } from '@/store/library';
import { useUi } from '@/store/ui';
import { FolderIcon } from './FolderSheet';
import { liveFolders, sortFolders } from './select';
import type { Folder } from '@/lib/types';

/** Choose a destination folder for documents and/or folders. */
export function MoveSheet({ docIds, folderIds = [], onClose, onDone }: { docIds: string[] | null; folderIds?: string[]; onClose: () => void; onDone?: () => void }) {
  const t = useT();
  const lib = useLibrary();
  const toast = useUi((s) => s.toast);
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const open = docIds != null;
  const folders = liveFolders(lib.folders);

  // A folder can't be moved into itself or one of its subfolders.
  const blocked = useMemo(() => {
    const out = new Set(folderIds);
    for (let changed = true; changed;) {
      changed = false;
      for (const f of folders) if (f.parentId && out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); changed = true; }
    }
    return out;
  }, [folderIds, folders]);

  const rows: { f: Folder; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const f of sortFolders(folders.filter((x) => x.parentId === parent), 'manual')) {
      rows.push({ f, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);

  const move = async () => {
    if (target === undefined) return;
    await lib.moveDocs(docIds ?? [], target);
    for (const id of folderIds) await lib.moveFolder(id, target);
    const n = (docIds?.length ?? 0) + folderIds.length;
    toast({ kind: 'success', text: t('move.done', { n: plural(t, 'n.items', n) }) });
    onDone?.();
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={t('move.title')} width={480}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={target === undefined} onClick={() => void move()}>{t('move.here')}</Button></>}>
      <div className="flex flex-col">
        <button type="button" onClick={() => setTarget(null)} className={cx('press flex h-12 items-center gap-3 rounded-[12px] px-3 text-left', target === null && 'bg-accent-soft')}>
          <Icon name="library" className="text-accent" /> <span className="flex-1 text-[15px] font-medium">{t('nav.library')}</span>
          {target === null && <Icon name="check" className="text-accent" />}
        </button>
        {rows.map(({ f, depth }) => {
          const dis = blocked.has(f.id);
          return (
            <button key={f.id} type="button" disabled={dis} onClick={() => setTarget(f.id)}
              className={cx('press flex h-12 items-center gap-3 rounded-[12px] px-3 text-left disabled:opacity-35', target === f.id && 'bg-accent-soft')}
              style={{ paddingLeft: 12 + (depth + 1) * 20 }}>
              <FolderIcon color={f.color} emoji={f.emoji} size={30} />
              <span className="flex-1 truncate text-[15px]">{f.name}</span>
              {target === f.id && <Icon name="check" className="text-accent" />}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
