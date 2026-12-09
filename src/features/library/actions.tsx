import { useState, type ReactNode } from 'react';
import { Icon } from '@/ui/Icons';
import { ConfirmSheet, type MenuItem } from '@/ui/controls';
import { useT, plural } from '@/i18n';
import { useLibrary } from '@/store/library';
import { useUi } from '@/store/ui';
import { saveFile, safeName } from '@/lib/share';
import { exportAnnotatedPdf } from '@/features/annotate/exportPdf';
import type { Doc, Folder } from '@/lib/types';
import { FolderSheet } from './FolderSheet';
import { MoveSheet } from './MoveSheet';
import { DocInfoSheet } from './DocInfoSheet';
import { liveDocs } from './select';

/**
 * Document and folder actions shared by every list (Library, Search, Recent, Favorites).
 * Destructive actions ask for confirmation and offer Undo.
 */
export function useItemActions() {
  const t = useT();
  const lib = useLibrary();
  const ui = useUi();
  const [info, setInfo] = useState<string | null>(null);
  const [move, setMove] = useState<{ docs: string[]; folders: string[]; done?: () => void } | null>(null);
  const [editFolder, setEditFolder] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; run: () => void } | null>(null);

  const deleteDocs = (ids: string[], done?: () => void) => setConfirm({
    title: t('delete.docsTitle', { n: plural(t, 'n.docs', ids.length) }),
    message: t('delete.docsMessage'),
    run: async () => {
      const undo = await lib.deleteDocs(ids);
      done?.();
      ui.toast({ kind: 'info', text: t('delete.done', { n: plural(t, 'n.docs', ids.length) }), action: { label: t('common.undo'), run: () => void undo() } });
    },
  });

  const deleteFolder = (f: Folder) => {
    const inside = liveDocs(lib.docs).filter((d) => d.folderId === f.id).length;
    setConfirm({
      title: t('delete.folderTitle', { name: f.name }),
      message: inside ? t('delete.folderMessageDocs', { n: plural(t, 'n.docs', inside) }) : t('delete.folderMessage'),
      run: async () => {
        const undo = await lib.deleteFolder(f.id);
        if (ui.folderId === f.id) ui.openFolder(f.parentId);
        ui.toast({ kind: 'info', text: t('delete.folderDone', { name: f.name }), action: { label: t('common.undo'), run: () => void undo() } });
      },
    });
  };

  const exportDoc = async (d: Doc) => {
    try {
      const blob = await exportAnnotatedPdf(d);
      const r = await saveFile(blob, `${safeName(d.name)} – ${t('doc.annotatedSuffix')}.pdf`);
      if (r !== 'cancelled') ui.toast({ kind: 'success', text: t('doc.exported') });
    } catch {
      ui.toast({ kind: 'error', text: t('doc.exportFailed') });
    }
  };

  const docMenu = (d: Doc): MenuItem[] => [
    { label: t('common.open'), icon: <Icon name="doc" size={18} />, onSelect: () => ui.openReader({ docId: d.id }) },
    { label: t('doc.renameInfo'), icon: <Icon name="rename" size={18} />, onSelect: () => setInfo(d.id) },
    { label: d.favorite ? t('doc.unfavorite') : t('doc.favorite'), icon: <Icon name="star" size={18} fill={d.favorite} />, onSelect: () => void lib.updateDoc(d.id, { favorite: !d.favorite }) },
    { label: t('common.move'), icon: <Icon name="move" size={18} />, onSelect: () => setMove({ docs: [d.id], folders: [] }) },
    { label: t('common.duplicate'), icon: <Icon name="duplicate" size={18} />, onSelect: async () => { await lib.duplicateDoc(d.id); ui.toast({ kind: 'success', text: t('doc.duplicated') }); } },
    { label: t('doc.exportAnnotated'), icon: <Icon name="share" size={18} />, onSelect: () => void exportDoc(d) },
    { label: t('common.delete'), icon: <Icon name="trash" size={18} />, destructive: true, onSelect: () => deleteDocs([d.id]) },
  ];

  const folderMenu = (f: Folder): MenuItem[] => [
    { label: t('common.open'), icon: <Icon name="folder" size={18} />, onSelect: () => ui.openFolder(f.id) },
    { label: t('folder.edit'), icon: <Icon name="palette" size={18} />, onSelect: () => setEditFolder(f.id) },
    { label: t('common.move'), icon: <Icon name="move" size={18} />, onSelect: () => setMove({ docs: [], folders: [f.id] }) },
    { label: t('common.delete'), icon: <Icon name="trash" size={18} />, destructive: true, onSelect: () => deleteFolder(f) },
  ];

  const sheets: ReactNode = (
    <>
      <DocInfoSheet docId={info} onClose={() => setInfo(null)} />
      <MoveSheet docIds={move ? move.docs : null} folderIds={move?.folders ?? []} onClose={() => setMove(null)} onDone={move?.done} />
      <FolderSheet open={!!editFolder} folderId={editFolder} onClose={() => setEditFolder(null)} />
      <ConfirmSheet open={!!confirm} title={confirm?.title ?? ''} message={confirm?.message ?? ''} confirm={t('common.delete')} destructive onClose={() => setConfirm(null)} onConfirm={() => confirm?.run()} />
    </>
  );

  return { docMenu, folderMenu, sheets, deleteDocs, moveItems: (docs: string[], folders: string[], done?: () => void) => setMove({ docs, folders, done }), showInfo: setInfo };
}
