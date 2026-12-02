/** Top bar of a studio: project name, save status and the main editing tools. */
import { type ReactNode } from 'react';
import { useApp } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import type { TimelineKey } from '@/types/project';
import { IconButton, cx } from '@/ui/controls';
import { IconCopy, IconExport, IconImport, IconInspector, IconMagnet, IconPaste, IconRedo, IconScissors, IconSync, IconTrash, IconUndo } from '@/ui/Icons';
import { Commands } from './editCommands';

export function SaveIndicator() {
  const state = useProject((s) => s.saveState);
  const error = useProject((s) => s.saveError);
  const label = { saved: 'Salvato', saving: 'Salvataggio…', unsaved: 'Modifiche in corso', error: 'Errore di salvataggio' }[state];
  return (
    <button onClick={() => void useProject.getState().saveNow()} title={error ?? 'Salvataggio automatico su questo dispositivo'}
      className={cx('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium', state === 'error' ? 'bg-danger/15 text-danger' : 'text-fg3')}>
      <span className={cx('h-2 w-2 rounded-full', state === 'saved' && 'bg-success', state === 'saving' && 'animate-pulse bg-accent', state === 'unsaved' && 'bg-warning', state === 'error' && 'bg-danger')} />
      {label}
    </button>
  );
}

export function StudioToolbar({ tlKey, title, onImport, onSync, onExport, inspectorOpen, onToggleInspector, extra }: {
  tlKey: TimelineKey; title: string; onImport: () => void; onSync: () => void; onExport: () => void;
  inspectorOpen: boolean; onToggleInspector: () => void; extra?: ReactNode;
}) {
  const name = useProject((s) => s.project?.name);
  const canUndo = useProject((s) => s.undoStack.length > 0);
  const canRedo = useProject((s) => s.redoStack.length > 0);
  const hasSel = useProject((s) => s.selection.size > 0 || !!s.selectedCutId);
  const hasClip = useProject((s) => s.clipboard.length > 0);
  const snapping = useApp((s) => s.settings.snapping);
  const update = useApp((s) => s.updateSettings);
  const { undo, redo } = useProject.getState();
  const sep = <span className="mx-1 h-6 w-px bg-sep" />;
  return (
    <div className="glass flex shrink-0 items-center gap-1 overflow-x-auto rounded-[22px] px-2 py-1.5 no-scrollbar">
      <div className="mr-2 shrink-0 pl-2">
        <div className="text-[11px] font-semibold tracking-wide whitespace-nowrap text-accent uppercase">{title}</div>
        <div className="flex items-center gap-1">
          <span className="max-w-[120px] truncate text-[16px] font-semibold tracking-tight lg:max-w-[240px]">{name}</span>
          <SaveIndicator />
        </div>
      </div>
      <div className="flex-1" />
      <IconButton label="Annulla (⌘Z)" disabled={!canUndo} onClick={undo}><IconUndo /></IconButton>
      <IconButton label="Ripeti (⇧⌘Z)" disabled={!canRedo} onClick={redo}><IconRedo /></IconButton>
      {sep}
      <IconButton label="Importa" onClick={onImport}><IconImport /></IconButton>
      <IconButton label="Dividi alla testina (S)" onClick={() => Commands.split(tlKey)}><IconScissors /></IconButton>
      <IconButton label="Copia (⌘C)" disabled={!hasSel} onClick={() => Commands.copy(tlKey)}><IconCopy /></IconButton>
      <IconButton label="Incolla alla testina (⌘V)" disabled={!hasClip} onClick={() => Commands.paste(tlKey)}><IconPaste /></IconButton>
      <IconButton label="Elimina (⌫)" disabled={!hasSel} onClick={() => Commands.delete(tlKey)}><IconTrash /></IconButton>
      <IconButton label="Aggancio magnetico" active={snapping} onClick={() => update({ snapping: !snapping })}><IconMagnet /></IconButton>
      <IconButton label="Sincronizza registrazioni" onClick={onSync}><IconSync /></IconButton>
      {extra}
      {sep}
      <IconButton label="Pannello proprietà" active={inspectorOpen} onClick={onToggleInspector}><IconInspector /></IconButton>
      <button onClick={onExport} className="press ml-1 flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-[15px] font-semibold text-white shadow-[0_4px_14px_rgb(var(--accent-rgb)/.35)]">
        <IconExport size={18} />Esporta
      </button>
    </div>
  );
}
