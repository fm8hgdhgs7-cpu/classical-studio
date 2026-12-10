import { useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/ui/Icons';
import { Button, EmptyState, IconButton, Menu, cx } from '@/ui/controls';
import { useT, plural } from '@/i18n';
import { useLibrary, isPdf } from '@/store/library';
import { useSettings, type SortMode } from '@/store/settings';
import { useUi } from '@/store/ui';
import { FolderSheet } from './FolderSheet';
import { DocRow, DocTile, FolderRow, FolderTile } from './Items';
import { useItemActions } from './actions';
import { folderPath, liveDocs, liveFolders, sortDocs, sortFolders } from './select';
import { useLibraryDrag, type DragPayload, type DropTarget } from './dnd';

/** Import PDFs (Files app, iCloud Drive, other providers, local storage) into a folder. */
export function useImporter(folderId: string | null) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const toast = useUi((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const run = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try {
      const { imported, failed } = await useLibrary.getState().importFiles(files, folderId);
      if (imported.length) toast({ kind: 'success', text: t('import.done', { n: plural(t, 'n.docs', imported.length) }) });
      if (failed.length) toast({ kind: 'error', text: t('import.failed', { names: failed.join(', ') }) });
    } finally {
      setBusy(false);
    }
  };
  const element = (
    <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden
      onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void run(f); }} />
  );
  return { open: () => input.current?.click(), run, busy, element };
}

const SORTS: SortMode[] = ['manual', 'name', 'composer', 'added', 'opened'];

export function LibraryView() {
  const t = useT();
  const ui = useUi();
  const lib = useLibrary();
  const settings = useSettings();
  const folderId = ui.folderId;
  const folders = liveFolders(lib.folders);
  const docs = liveDocs(lib.docs);
  const current = folderId ? folders.find((f) => f.id === folderId) : undefined;
  const path = folderPath(folders, folderId);
  const actions = useItemActions();
  const importer = useImporter(folderId);
  const [newFolder, setNewFolder] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [fileOver, setFileOver] = useState(false);

  const subFolders = useMemo(() => sortFolders(folders.filter((f) => f.parentId === folderId), settings.sort), [folders, folderId, settings.sort]);
  const items = useMemo(() => sortDocs(docs.filter((d) => d.folderId === folderId), settings.sort), [docs, folderId, settings.sort]);
  const countIn = (id: string) => folders.filter((f) => f.parentId === id).length + docs.filter((d) => d.folderId === id).length;

  const selRef = useRef(sel);
  selRef.current = sel;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const endSelect = () => { setSelecting(false); setSel(new Set()); };
  const selDocs = items.filter((d) => sel.has(d.id)).map((d) => d.id);
  const selFolders = subFolders.filter((f) => sel.has(f.id)).map((f) => f.id);

  const onDrop = async (p: DragPayload, target: Exclude<DropTarget, null>) => {
    if (target.type === 'into') {
      if (p.kind === 'doc') await lib.moveDocs(p.ids, target.folderId);
      else for (const id of p.ids) if (id !== target.folderId) await lib.moveFolder(id, target.folderId);
      ui.toast({ kind: 'success', text: t('move.done', { n: plural(t, 'n.items', p.ids.length) }) });
      endSelect();
      return;
    }
    const list = (p.kind === 'doc' ? items : subFolders).map((x) => x.id).filter((id) => !p.ids.includes(id));
    let at = list.indexOf(target.id);
    if (target.after) at++;
    list.splice(at, 0, ...p.ids);
    if (p.kind === 'doc') await lib.reorderDocs(list); else await lib.reorderFolders(list);
  };
  // Long-pressing an item starts selection mode with that item selected (keep holding to drag).
  const onLongPress = (_kind: 'doc' | 'folder', id: string) => {
    setSelecting(true);
    setSel((s) => new Set(s).add(id));
  };
  const { drag, bind } = useLibraryDrag((p, tg) => void onDrop(p, tg), settings.sort === 'manual', onLongPress);
  const payloadFor = (kind: 'doc' | 'folder', id: string, name: string) => (): DragPayload => {
    // Read the selection at drag time: a long press may have just selected this item.
    const cur = selRef.current;
    const ids = cur.has(id) ? (kind === 'doc' ? items : subFolders).filter((x) => cur.has(x.id)).map((x) => x.id) : [id];
    return { kind, ids, label: ids.length > 1 ? plural(t, 'n.items', ids.length) : name };
  };
  const hint = (kind: 'doc' | 'folder', id: string): 'into' | 'before' | 'after' | null => {
    const tg = drag?.target;
    if (!tg) return null;
    if (tg.type === 'into') return kind === 'folder' && tg.folderId === id ? 'into' : null;
    return tg.id === id && tg.kind === kind ? (tg.after ? 'after' : 'before') : null;
  };

  const grid = settings.libraryView === 'grid';
  const empty = !subFolders.length && !items.length;

  const breadcrumb: ReactNode = (
    <nav className="flex min-w-0 items-center gap-0.5 text-[13px] text-fg2" aria-label={t('lib.path')}>
      <button type="button" data-drop-into="" onClick={() => ui.openFolder(null)} className={cx('press rounded-full px-2 py-1 hover:bg-fill', drag?.target?.type === 'into' && drag.target.folderId === null && 'bg-accent-soft text-accent')}>{t('nav.library')}</button>
      {path.map((f, i) => (
        <span key={f.id} className="flex min-w-0 items-center gap-0.5">
          <Icon name="chevronRight" size={13} className="shrink-0 text-fg3" />
          <button type="button" data-drop-into={f.id} disabled={i === path.length - 1} onClick={() => ui.openFolder(f.id)} className="press truncate rounded-full px-2 py-1 hover:bg-fill disabled:text-fg">{f.name}</button>
        </span>
      ))}
    </nav>
  );

  return (
    <div
      className="relative flex h-full flex-col"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setFileOver(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setFileOver(false); }}
      onDrop={(e) => { e.preventDefault(); setFileOver(false); void importer.run([...e.dataTransfer.files].filter(isPdf)); }}
    >
      {importer.element}
      <header className="shrink-0 px-6 pt-[calc(env(safe-area-inset-top)+1rem)] pb-2">
        <div className="flex min-h-11 items-center gap-2">
          {current && <IconButton label={t('common.back')} onClick={() => ui.openFolder(current.parentId)}><Icon name="back" /></IconButton>}
          <div className="min-w-0 flex-1">{breadcrumb}</div>
          {selecting ? (
            <Button variant="plain" onClick={endSelect}>{t('common.done')}</Button>
          ) : (
            <>
              <IconButton label={grid ? t('lib.listView') : t('lib.gridView')} onClick={() => settings.set({ libraryView: grid ? 'list' : 'grid' })}><Icon name={grid ? 'list' : 'grid'} /></IconButton>
              <Menu items={SORTS.map((s) => ({ label: t(`sort.${s}`), icon: settings.sort === s ? <Icon name="check" size={18} className="text-accent" /> : undefined, onSelect: () => settings.set({ sort: s }) }))}
                trigger={(toggleMenu) => <IconButton label={t('lib.sort')} onClick={toggleMenu}><Icon name="sort" /></IconButton>} />
              <Button variant="plain" size="sm" onClick={() => setSelecting(true)} disabled={empty} className="h-10 px-3">{t('lib.select')}</Button>
              <IconButton label={t('folder.new')} onClick={() => setNewFolder(true)}><Icon name="folderPlus" /></IconButton>
              <Button variant="primary" size="sm" onClick={importer.open} disabled={importer.busy} className="ml-1 h-10 px-4">
                <Icon name="import" size={18} />{importer.busy ? t('import.importing') : t('import.button')}
              </Button>
            </>
          )}
        </div>
        <div className="mt-1 flex items-center gap-3 px-1">
          {current?.emoji && <span className="text-[30px] leading-none">{current.emoji}</span>}
          <h1 className="truncate text-[32px] font-bold tracking-tight">{current?.name ?? t('nav.library')}</h1>
          {settings.sort !== 'manual' && <span className="rounded-full bg-fill px-2.5 py-1 text-[12px] font-medium text-fg2">{t(`sort.${settings.sort}`)}</span>}
        </div>
      </header>

      <div className="scroll-y min-h-0 flex-1 px-4 pb-28">
        {empty ? (
          <EmptyState icon={<Icon name="doc" size={30} />} title={t('lib.emptyTitle')} text={t('lib.emptyText')}
            action={<Button variant="primary" onClick={importer.open}><Icon name="import" size={18} />{t('import.button')}</Button>} />
        ) : grid ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-2 gap-y-3 pt-2">
            {subFolders.map((f) => (
              <FolderTile key={f.id} folder={f} count={countIn(f.id)} selecting={selecting} selected={sel.has(f.id)}
                onOpen={() => ui.openFolder(f.id)} onToggle={() => toggle(f.id)} menu={actions.folderMenu(f)}
                drag={bind(payloadFor('folder', f.id, f.name), 'folder', f.id)} dropHint={hint('folder', f.id)} dragging={!!drag?.payload.ids.includes(f.id)} />
            ))}
            {items.map((d) => (
              <DocTile key={d.id} doc={d} selecting={selecting} selected={sel.has(d.id)}
                onOpen={() => ui.openReader({ docId: d.id })} onToggle={() => toggle(d.id)} menu={actions.docMenu(d)}
                drag={bind(payloadFor('doc', d.id, d.name), 'doc', d.id)} dropHint={hint('doc', d.id)} dragging={!!drag?.payload.ids.includes(d.id)} />
            ))}
          </div>
        ) : (
          <div className="card mt-2 flex flex-col rounded-[18px] p-1.5 [&>*+*]:hairline-t">
            {subFolders.map((f) => (
              <FolderRow key={f.id} folder={f} count={countIn(f.id)} selecting={selecting} selected={sel.has(f.id)}
                onOpen={() => ui.openFolder(f.id)} onToggle={() => toggle(f.id)} menu={actions.folderMenu(f)}
                drag={bind(payloadFor('folder', f.id, f.name), 'folder', f.id)} dropHint={hint('folder', f.id)} dragging={!!drag?.payload.ids.includes(f.id)} />
            ))}
            {items.map((d) => (
              <DocRow key={d.id} doc={d} selecting={selecting} selected={sel.has(d.id)}
                onOpen={() => ui.openReader({ docId: d.id })} onToggle={() => toggle(d.id)} menu={actions.docMenu(d)}
                drag={bind(payloadFor('doc', d.id, d.name), 'doc', d.id)} dropHint={hint('doc', d.id)} dragging={!!drag?.payload.ids.includes(d.id)} />
            ))}
          </div>
        )}
        {!empty && !selecting && <p className="mt-6 text-center text-[12.5px] text-fg3">{t('lib.dragHint')}</p>}
      </div>

      {/* Selection toolbar */}
      {selecting && (
        <div className="glass-strong anim-sheet absolute bottom-[calc(env(safe-area-inset-bottom)+16px)] left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full px-2 py-1.5">
          <Button variant="plain" size="sm" onClick={() => setSel(sel.size ? new Set() : new Set([...subFolders.map((f) => f.id), ...items.map((d) => d.id)]))}>{sel.size ? t('lib.deselectAll') : t('lib.selectAll')}</Button>
          <span className="px-2 text-[13px] text-fg2 tabular">{t('lib.selected', { n: sel.size })}</span>
          <IconButton label={t('common.move')} disabled={!sel.size} onClick={() => actions.moveItems(selDocs, selFolders, endSelect)}><Icon name="move" /></IconButton>
          <IconButton label={t('doc.favorite')} disabled={!selDocs.length} onClick={() => { const all = selDocs.every((id) => lib.docs.find((d) => d.id === id)?.favorite); selDocs.forEach((id) => void lib.updateDoc(id, { favorite: !all })); }}><Icon name="star" /></IconButton>
          <IconButton label={t('common.duplicate')} disabled={selDocs.length !== 1 || selFolders.length > 0} onClick={() => { void lib.duplicateDoc(selDocs[0]); endSelect(); }}><Icon name="duplicate" /></IconButton>
          <IconButton label={t('common.delete')} disabled={!selDocs.length || selFolders.length > 0} className="text-danger" onClick={() => actions.deleteDocs(selDocs, endSelect)}><Icon name="trash" /></IconButton>
        </div>
      )}

      {fileOver && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-[28px] border-2 border-dashed border-accent bg-accent-soft/80">
          <div className="text-[18px] font-semibold text-accent">{t('import.dropHere')}</div>
        </div>
      )}

      {drag && createPortal(
        <div className="glass-strong pointer-events-none fixed z-[80] flex items-center gap-2 rounded-[14px] px-3 py-2 text-[14px] font-medium" style={{ left: drag.x + 14, top: drag.y + 14 }}>
          <Icon name={drag.payload.kind === 'doc' ? 'doc' : 'folder'} size={18} className="text-accent" />{drag.payload.label}
        </div>,
        document.body,
      )}

      <FolderSheet open={newFolder} parentId={folderId} onClose={() => setNewFolder(false)} />
      {actions.sheets}
    </div>
  );
}
