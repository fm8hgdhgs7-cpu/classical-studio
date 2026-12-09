import { useMemo, useState } from 'react';
import { create } from 'zustand';
import { Icon, Logo } from '@/ui/Icons';
import { Button, EmptyState, Segmented, cx } from '@/ui/controls';
import { useT, plural } from '@/i18n';
import { useLibrary } from '@/store/library';
import { useSettings } from '@/store/settings';
import { useUi } from '@/store/ui';
import { usePractice } from '@/features/practice/practiceStore';
import { clock } from '@/lib/format';
import { DocRow, DocThumb, DocTile, FolderRow } from './Items';
import { FolderIcon, FolderSheet } from './FolderSheet';
import { useItemActions } from './actions';
import { folderPath, liveDocs, liveFolders, search, sortDocs, sortFolders } from './select';
import { useImporter } from './LibraryView';

export const useSearch = create<{ q: string; field: 'all' | 'composer' | 'title' | 'folder'; set: (p: Partial<{ q: string; field: 'all' | 'composer' | 'title' | 'folder' }>) => void }>((set) => ({
  q: '', field: 'all', set: (p) => set(p),
}));

function SearchField({ autoFocus, onFocus }: { autoFocus?: boolean; onFocus?: () => void }) {
  const t = useT();
  const { q, set } = useSearch();
  return (
    <label className="flex h-11 items-center gap-2 rounded-[12px] bg-fill px-3 text-fg2 focus-within:ring-2 focus-within:ring-accent/40">
      <Icon name="search" size={18} />
      <input value={q} onChange={(e) => set({ q: e.target.value })} onFocus={onFocus} autoFocus={autoFocus} placeholder={t('search.placeholder')} aria-label={t('nav.search')}
        className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-fg outline-none placeholder:text-fg3" type="search" enterKeyHint="search" />
      {q && <button type="button" onClick={() => set({ q: '' })} aria-label={t('common.clear')} className="press rounded-full bg-fill2 p-0.5"><Icon name="close" size={14} /></button>}
    </label>
  );
}

function Title({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className="flex shrink-0 items-end justify-between gap-3 px-7 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-3">
      <h1 className="text-[32px] font-bold tracking-tight">{children}</h1>
      {right}
    </header>
  );
}

const location = (folders: ReturnType<typeof liveFolders>, id: string | null, root: string) => folderPath(folders, id).map((f) => f.name).join(' › ') || root;

/** Home: the archive at a glance — folders, recent scores, practice. */
export function HomeView() {
  const t = useT();
  const ui = useUi();
  const lib = useLibrary();
  const sort = useSettings((s) => s.sort);
  const folders = liveFolders(lib.folders);
  const docs = liveDocs(lib.docs);
  const roots = sortFolders(folders.filter((f) => !f.parentId), sort);
  const recent = docs.filter((d) => d.lastOpenedAt).sort((a, b) => b.lastOpenedAt! - a.lastOpenedAt!).slice(0, 8);
  const [newFolder, setNewFolder] = useState(false);
  const importer = useImporter(null);
  const run = usePractice((s) => s.run);
  const sessions = usePractice((s) => s.sessions);
  const hour = new Date().getHours();
  const countIn = (id: string) => folders.filter((f) => f.parentId === id).length + docs.filter((d) => d.folderId === id).length;

  return (
    <div className="scroll-y h-full pb-24">
      {importer.element}
      <header className="flex items-center gap-4 px-7 pt-[calc(env(safe-area-inset-top)+1.75rem)] pb-2">
        <Logo size={52} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold tracking-[.18em] text-accent">CLASSICO</div>
          <h1 className="truncate text-[30px] font-bold tracking-tight">{t(hour < 12 ? 'home.morning' : hour < 18 ? 'home.afternoon' : 'home.evening')}</h1>
        </div>
        <Button variant="primary" size="sm" className="h-10 px-4" onClick={importer.open} disabled={importer.busy}><Icon name="import" size={18} />{t('import.button')}</Button>
      </header>
      <div className="px-7 pt-3 pb-2"><SearchField onFocus={() => ui.go('search')} /></div>

      {run && (
        <button type="button" onClick={() => ui.go('practice')} className="press mx-7 mt-4 flex w-[calc(100%-56px)] items-center gap-4 rounded-[20px] bg-accent p-4 text-left text-white shadow-[0_10px_30px_rgb(var(--accent-rgb)/.3)]">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/20"><Icon name="practice" size={26} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] opacity-85">{t('home.practiceRunning')}</div>
            <div className="truncate text-[17px] font-semibold">{sessions.find((s) => s.id === run.sessionId)?.title}</div>
          </div>
          <PracticeClock />
        </button>
      )}

      <section className="px-5 pt-6">
        <div className="mb-2 flex items-center justify-between px-2">
          <h2 className="text-[20px] font-semibold">{t('home.folders')}</h2>
          <Button variant="plain" size="sm" onClick={() => ui.openFolder(null)}>{t('home.seeAll')}</Button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
          {roots.map((f) => (
            <button key={f.id} type="button" onClick={() => ui.openFolder(f.id)} className="press card flex items-center gap-3 rounded-[18px] p-3 text-left">
              <FolderIcon color={f.color} emoji={f.emoji} size={52} />
              <div className="min-w-0">
                <div className="truncate text-[15px] font-semibold">{f.name}</div>
                <div className="text-[12.5px] text-fg2">{plural(t, 'n.items', countIn(f.id))}</div>
              </div>
            </button>
          ))}
          <button type="button" onClick={() => setNewFolder(true)} className="press flex min-h-[78px] items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-sep text-[14px] font-medium text-fg2">
            <Icon name="folderPlus" size={20} />{t('folder.new')}
          </button>
        </div>
      </section>

      <section className="pt-7">
        <div className="mb-2 flex items-center justify-between px-7">
          <h2 className="text-[20px] font-semibold">{t('nav.recent')}</h2>
          {recent.length > 0 && <Button variant="plain" size="sm" onClick={() => ui.go('recent')}>{t('home.seeAll')}</Button>}
        </div>
        {recent.length ? (
          <div className="no-scrollbar scroll-x flex gap-4 px-7 pb-2">
            {recent.map((d) => (
              <button key={d.id} type="button" onClick={() => ui.openReader({ docId: d.id })} className="press w-[132px] shrink-0 text-left">
                <DocThumb doc={d} className="aspect-[3/4] w-full" />
                <div className="mt-1.5 line-clamp-2 text-[13.5px] leading-tight font-medium">{d.name}</div>
                {d.composer && <div className="truncate text-[12px] text-fg2">{d.composer}</div>}
              </button>
            ))}
          </div>
        ) : (
          <p className="px-7 text-[14px] text-fg2">{docs.length ? t('home.noRecent') : t('home.welcome')}</p>
        )}
      </section>

      <section className="px-7 pt-7">
        <button type="button" onClick={() => ui.go('practice')} className="press card flex w-full items-center gap-4 rounded-[20px] p-4 text-left">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name="timer" size={24} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-[16px] font-semibold">{t('nav.practice')}</div>
            <div className="text-[13px] text-fg2">{t('home.practiceText')}</div>
          </div>
          <Icon name="chevronRight" className="text-fg3" />
        </button>
      </section>
      <FolderSheet open={newFolder} parentId={null} onClose={() => setNewFolder(false)} />
    </div>
  );
}

function PracticeClock() {
  const study = usePractice((s) => s.studyMs());
  usePractice((s) => s.tick);
  return <div className="tabular text-[22px] font-semibold">{clock(study)}</div>;
}

export function SearchView() {
  const t = useT();
  const ui = useUi();
  const lib = useLibrary();
  const { q, field, set } = useSearch();
  const actions = useItemActions();
  const folders = liveFolders(lib.folders);
  const docs = liveDocs(lib.docs);
  const hits = useMemo(() => search(q, docs, folders, field), [q, docs, folders, field]);
  const composers = useMemo(() => [...new Set(docs.map((d) => d.composer).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [docs]);

  return (
    <div className="flex h-full flex-col">
      <Title>{t('nav.search')}</Title>
      <div className="flex flex-col gap-3 px-7 pb-3">
        <SearchField autoFocus />
        <Segmented value={field} onChange={(v) => set({ field: v })} className="max-w-[520px]" options={[
          { value: 'all', label: t('search.all') }, { value: 'composer', label: t('search.composer') }, { value: 'title', label: t('search.title') }, { value: 'folder', label: t('search.folder') },
        ]} />
      </div>
      <div className="scroll-y min-h-0 flex-1 px-5 pb-24">
        {!q.trim() ? (
          composers.length ? (
            <div className="px-2 pt-2">
              <div className="mb-2 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('search.composers')}</div>
              <div className="flex flex-wrap gap-2">
                {composers.map((c) => <button key={c} type="button" onClick={() => set({ q: c, field: 'composer' })} className="press rounded-full bg-fill px-3.5 py-2 text-[14px] font-medium">{c}</button>)}
              </div>
            </div>
          ) : <EmptyState icon={<Icon name="search" size={28} />} title={t('search.emptyTitle')} text={t('search.emptyText')} />
        ) : hits.length ? (
          <>
            <div className="px-2 pb-2 text-[13px] text-fg2">{t('search.results', { n: hits.length })}</div>
            <div className="card flex flex-col rounded-[18px] p-1.5 [&>*+*]:hairline-t">
              {hits.map((h) => {
                if (h.kind === 'folder') {
                  const f = folders.find((x) => x.id === h.id)!;
                  return <FolderRow key={h.id} folder={f} count={docs.filter((d) => d.folderId === f.id).length} selecting={false} selected={false} onOpen={() => ui.openFolder(f.id)} onToggle={() => {}} menu={actions.folderMenu(f)} />;
                }
                const d = docs.find((x) => x.id === h.id)!;
                return <DocRow key={h.id} doc={d} selecting={false} selected={false} onOpen={() => ui.openReader({ docId: d.id })} onToggle={() => {}} menu={actions.docMenu(d)}
                  subtitle={<>{d.composer && <span className="font-medium text-fg">{d.composer} · </span>}<Icon name="folder" size={12} className="inline align-[-1px]" /> {location(folders, d.folderId, t('nav.library'))}</>} />;
              })}
            </div>
          </>
        ) : (
          <EmptyState icon={<Icon name="search" size={28} />} title={t('search.noResults')} text={t('search.noResultsText', { q })} />
        )}
      </div>
      {actions.sheets}
    </div>
  );
}

function DocCollection({ title, docs, empty, subtitle }: { title: string; docs: ReturnType<typeof liveDocs>; empty: { title: string; text: string; icon: 'recent' | 'star' }; subtitle?: (d: ReturnType<typeof liveDocs>[number]) => React.ReactNode }) {
  const ui = useUi();
  const actions = useItemActions();
  const view = useSettings((s) => s.libraryView);
  return (
    <div className="flex h-full flex-col">
      <Title>{title}</Title>
      <div className="scroll-y min-h-0 flex-1 px-5 pb-24">
        {!docs.length ? <EmptyState icon={<Icon name={empty.icon} size={28} />} title={empty.title} text={empty.text} /> : view === 'grid' ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-2 gap-y-3">
            {docs.map((d) => <DocTile key={d.id} doc={d} selecting={false} selected={false} onOpen={() => ui.openReader({ docId: d.id })} onToggle={() => {}} menu={actions.docMenu(d)} subtitle={subtitle?.(d)} />)}
          </div>
        ) : (
          <div className={cx('card flex flex-col rounded-[18px] p-1.5 [&>*+*]:hairline-t')}>
            {docs.map((d) => <DocRow key={d.id} doc={d} selecting={false} selected={false} onOpen={() => ui.openReader({ docId: d.id })} onToggle={() => {}} menu={actions.docMenu(d)} subtitle={subtitle?.(d)} />)}
          </div>
        )}
      </div>
      {actions.sheets}
    </div>
  );
}

export function RecentView() {
  const t = useT();
  const lang = useSettings((s) => s.lang);
  const docs = liveDocs(useLibrary((s) => s.docs)).filter((d) => d.lastOpenedAt).sort((a, b) => b.lastOpenedAt! - a.lastOpenedAt!).slice(0, 60);
  const rel = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const when = (ts: number) => {
    const m = Math.round((ts - Date.now()) / 60000);
    if (m > -60) return rel.format(m, 'minute');
    if (m > -1440) return rel.format(Math.round(m / 60), 'hour');
    return rel.format(Math.round(m / 1440), 'day');
  };
  return <DocCollection title={t('nav.recent')} docs={docs} subtitle={(d) => when(d.lastOpenedAt!)} empty={{ icon: 'recent', title: t('recent.emptyTitle'), text: t('recent.emptyText') }} />;
}

export function FavoritesView() {
  const t = useT();
  const sort = useSettings((s) => s.sort);
  const docs = sortDocs(liveDocs(useLibrary((s) => s.docs)).filter((d) => d.favorite), sort === 'manual' ? 'name' : sort);
  return <DocCollection title={t('nav.favorites')} docs={docs} empty={{ icon: 'star', title: t('fav.emptyTitle'), text: t('fav.emptyText') }} />;
}
