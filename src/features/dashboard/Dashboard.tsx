/** Projects: create, open, rename, duplicate, delete. Thumbnails & info per project. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ProjectsDB } from '@/lib/db';
import { formatDate, formatTime } from '@/lib/format';
import { timelineDuration } from '@/features/timeline/timelineOps';
import { toast, toastError, useApp } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import type { Project } from '@/types/project';
import { Button, Menu, cx } from '@/ui/controls';
import { IconCopy, IconFilm, IconMore, IconMusic, IconPlus, IconSearch, IconTrash, IconWave } from '@/ui/Icons';
import { duplicate, newProject, openProject, removeProject, renameProject } from '@/features/shared/projectActions';

export function Dashboard() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [query, setQuery] = useState('');
  const openId = useProject((s) => s.project?.id);
  const openUpdated = useProject((s) => s.project?.updatedAt);
  const { prompt, confirm } = useApp.getState();

  const refresh = useCallback(async () => {
    try { setProjects(await ProjectsDB.list()); } catch (e) { toastError('Impossibile leggere i progetti', e); setProjects([]); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh, openUpdated]);

  const filtered = useMemo(() => (projects ?? []).filter((p) => p.name.toLowerCase().includes(query.toLowerCase())), [projects, query]);

  const create = async () => {
    const name = await prompt({ title: 'Nuovo progetto', message: 'Dai un nome al progetto, ad esempio il brano o l’evento.', value: 'Nuovo progetto', confirmLabel: 'Crea' });
    if (!name) return;
    const p = await newProject(name);
    await openProject(p.id, 'audio');
  };
  const rename = async (p: Project) => {
    const name = await prompt({ title: 'Rinomina progetto', value: p.name, confirmLabel: 'Rinomina' });
    if (!name || name === p.name) return;
    await renameProject(p.id, name);
    if (openId === p.id) await useProject.getState().saveNow();
    void refresh();
  };
  const dup = async (p: Project) => { await duplicate(p.id); toast({ kind: 'success', title: 'Progetto duplicato' }); void refresh(); };
  const del = async (p: Project) => {
    const ok = await confirm({
      title: `Eliminare «${p.name}»?`,
      message: 'Il progetto e i file multimediali usati solo da questo progetto verranno eliminati definitivamente da questo dispositivo. L’operazione non può essere annullata.',
      confirmLabel: 'Elimina', destructive: true,
    });
    if (!ok) return;
    await removeProject(p.id);
    toast({ kind: 'success', title: 'Progetto eliminato' });
    void refresh();
  };

  return (
    <div className="scroll-y h-full px-6 pt-[max(24px,env(safe-area-inset-top))] pb-28 md:px-10">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold tracking-wide text-accent uppercase">Classical Studio</p>
          <h1 className="text-[34px] font-bold tracking-tight">Projects</h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="glass flex h-10 items-center gap-2 rounded-full px-3.5">
            <IconSearch size={17} className="text-fg3" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca" className="w-36 bg-transparent text-[15px] outline-none placeholder:text-fg3 md:w-52" />
          </div>
          <Button variant="primary" onClick={create}><IconPlus size={18} />Nuovo progetto</Button>
        </div>
      </header>

      {projects === null ? null : projects.length === 0 ? (
        <EmptyState onCreate={create} />
      ) : (
        <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }}>
          <button onClick={create} className="press glass flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded-[24px] border-dashed text-fg2 hover:text-accent">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-fill"><IconPlus size={26} /></span>
            <span className="text-[15px] font-medium">Nuovo progetto</span>
          </button>
          {filtered.map((p) => (
            <ProjectCard key={p.id} p={p} isOpen={p.id === openId}
              onOpen={() => openProject(p.id)} onRename={() => rename(p)} onDuplicate={() => dup(p)} onDelete={() => del(p)} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectCard({ p, isOpen, onOpen, onRename, onDuplicate, onDelete }: { p: Project; isOpen: boolean; onOpen: () => void; onRename: () => void; onDuplicate: () => void; onDelete: () => void }) {
  const aDur = timelineDuration(p.audio);
  const vDur = timelineDuration(p.video);
  const nTracks = p.audio.tracks.length + p.video.tracks.length;
  return (
    <div className={cx('glass anim-pop group relative overflow-hidden rounded-[24px] transition-shadow', isOpen && 'ring-2 ring-accent')}>
      <button onClick={onOpen} className="press block w-full text-left" aria-label={`Apri ${p.name}`}>
        <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-[rgb(var(--accent-rgb)/.25)] to-[rgba(191,90,242,.18)]">
          {p.thumbnail
            ? <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />
            : <div className="flex h-full items-center justify-center text-[rgb(var(--accent-rgb)/.7)]"><IconMusic size={52} strokeWidth={1.3} /></div>}
          {isOpen && <span className="absolute top-3 left-3 rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-white">Aperto</span>}
        </div>
      </button>
      <div className="relative px-4 pt-3 pb-4">
        <button onClick={onOpen} className="block w-full pr-10 text-left">
          <div className="truncate text-[17px] font-semibold tracking-tight">{p.name}</div>
          <div className="mt-0.5 text-[13px] text-fg3">{formatDate(p.updatedAt)}</div>
        </button>
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[12px] font-medium text-fg2">
          {aDur > 0 && <span className="flex items-center gap-1 rounded-full bg-fill px-2 py-0.5"><IconWave size={13} />{formatTime(aDur, false)}</span>}
          {vDur > 0 && <span className="flex items-center gap-1 rounded-full bg-fill px-2 py-0.5"><IconFilm size={13} />{formatTime(vDur, false)}</span>}
          <span className="rounded-full bg-fill px-2 py-0.5">{nTracks} {nTracks === 1 ? 'traccia' : 'tracce'}</span>
          <span className="rounded-full bg-fill px-2 py-0.5">{p.assetIds.length} media</span>
        </div>
        <div className="absolute top-2.5 right-2">
          <Menu
            trigger={(toggle) => <button onClick={toggle} aria-label="Azioni progetto" className="press flex h-10 w-10 items-center justify-center rounded-full text-fg2 hover:bg-fill"><IconMore size={20} /></button>}
            items={[
              { label: 'Apri', onSelect: onOpen },
              { label: 'Rinomina', onSelect: onRename },
              { label: 'Duplica', icon: <IconCopy size={17} />, onSelect: onDuplicate },
              { label: 'Elimina', icon: <IconTrash size={17} />, destructive: true, onSelect: onDelete },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="glass anim-sheet mx-auto mt-10 flex max-w-xl flex-col items-center rounded-[32px] px-8 py-14 text-center">
      <img src="icon.svg" alt="" className="mb-6 h-20 w-20 rounded-[22px] shadow-lg" />
      <h2 className="text-[24px] font-bold tracking-tight">Benvenuto in Classical Studio</h2>
      <p className="mt-2 max-w-md text-[15px] text-fg2">
        Monta le tue registrazioni di concerti, audizioni ed esami. Importa audio e video dall’app File, sincronizza più riprese e esporta il risultato finale.
      </p>
      <Button variant="primary" size="lg" className="mt-7" onClick={onCreate}><IconPlus size={20} />Crea il primo progetto</Button>
      <p className="mt-5 text-[12px] text-fg3">I progetti vengono salvati automaticamente su questo dispositivo e funzionano anche offline.</p>
    </div>
  );
}
