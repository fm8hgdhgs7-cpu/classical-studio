import { useMemo, useState } from 'react';
import { Icon } from '@/ui/Icons';
import { Button, ConfirmSheet, EmptyState, IconButton, Menu, PromptSheet, Segmented, Sheet, TextInput, cx } from '@/ui/controls';
import { useT, plural } from '@/i18n';
import { useLibrary } from '@/store/library';
import { useSettings } from '@/store/settings';
import { useUi } from '@/store/ui';
import { uid } from '@/lib/id';
import { clock, date, dateTime, duration } from '@/lib/format';
import type { PracticeItem, PracticeLog, PracticeSession } from '@/lib/types';
import { DocThumb } from '@/features/library/Items';
import { folderPath, liveDocs, liveFolders, search, sortDocs } from '@/features/library/select';
import { RECOVERY_MINUTES, usePractice } from './practiceStore';
import * as T from './timer';
import { DurationWheel } from './DurationWheel';
import { useSortable } from './useSortable';

type Exercise = Extract<PracticeItem, { kind: 'exercise' }>;

// ---------------------------------------------------------------------------------------------
// Exercise editor: library document (or none), optional page range, title
// ---------------------------------------------------------------------------------------------
function ExerciseSheet({ open, initial, onClose, onSave }: { open: boolean; initial: Exercise | null; onClose: () => void; onSave: (e: Exercise) => void }) {
  const t = useT();
  const lib = useLibrary();
  const docs = liveDocs(lib.docs);
  const folders = liveFolders(lib.folders);
  const [title, setTitle] = useState('');
  const [docId, setDocId] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [seeded, setSeeded] = useState<string | null>(null);
  const key = open ? initial?.id ?? 'new' : null;
  if (key !== seeded) {
    setSeeded(key);
    if (open) {
      setTitle(initial?.title ?? ''); setDocId(initial?.docId ?? null);
      setFrom(initial?.pageFrom ? String(initial.pageFrom) : ''); setTo(initial?.pageTo ? String(initial.pageTo) : ''); setQ('');
    }
  }
  const doc = docs.find((d) => d.id === docId);
  const list = q.trim() ? search(q, docs, folders).filter((h) => h.kind === 'doc').map((h) => docs.find((d) => d.id === h.id)!) : sortDocs(docs, 'name');
  const pf = Number(from) || null, pt = Number(to) || null;
  const valid = (title.trim() || doc) && (!pf || !doc || (pf >= 1 && pf <= doc.pageCount)) && (!pt || !pf || pt >= pf);

  const importAndPick = async () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/pdf,.pdf';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const { imported } = await useLibrary.getState().importFiles([f], null);
      if (imported[0]) { setDocId(imported[0].id); if (!title.trim()) setTitle(imported[0].name); }
    };
    input.click();
  };

  const save = () => {
    if (!valid) return;
    onSave({ id: initial?.id ?? uid(), kind: 'exercise', title: title.trim() || doc!.name, docId, pageFrom: pf, pageTo: pt ?? (pf && doc ? pf : null) });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={initial ? t('practice.editExercise') : t('practice.addExercise')} width={560}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!valid} onClick={save}>{initial ? t('common.save') : t('common.add')}</Button></>}>
      <div className="mb-1 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('practice.exerciseTitle')}</div>
      <TextInput value={title} onChange={setTitle} placeholder={doc?.name ?? t('practice.exercisePlaceholder')} label={t('practice.exerciseTitle')} />

      <div className="mt-4 mb-1 flex items-center justify-between">
        <span className="text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('practice.score')}</span>
        <Button variant="plain" size="sm" onClick={() => void importAndPick()}><Icon name="import" size={16} />{t('practice.importPdf')}</Button>
      </div>
      {doc ? (
        <div className="flex items-center gap-3 rounded-[14px] bg-accent-soft p-2">
          <DocThumb doc={doc} className="h-14 w-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-medium">{doc.name}</div>
            <div className="text-[12.5px] text-fg2">{plural(t, 'n.pages', doc.pageCount)}</div>
          </div>
          <Button size="sm" onClick={() => setDocId(null)}>{t('practice.change')}</Button>
        </div>
      ) : (
        <>
          <TextInput value={q} onChange={setQ} placeholder={t('search.placeholder')} />
          <div className="scroll-y mt-2 max-h-[240px] rounded-[14px] bg-fill p-1">
            {list.length ? list.map((d) => (
              <button key={d.id} type="button" onClick={() => { setDocId(d.id); if (!title.trim()) setTitle(d.name); }} className="press flex w-full items-center gap-3 rounded-[10px] p-1.5 text-left hover:bg-fill">
                <DocThumb doc={d} className="h-11 w-8 shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-[14.5px]">{d.name}</div>
                  <div className="truncate text-[12px] text-fg2">{[d.composer, folderPath(folders, d.folderId).map((f) => f.name).join(' › ')].filter(Boolean).join(' · ')}</div>
                </div>
              </button>
            )) : <div className="p-4 text-center text-[13.5px] text-fg2">{t('practice.noDocs')}</div>}
          </div>
          <p className="mt-1.5 text-[12.5px] text-fg2">{t('practice.scoreOptional')}</p>
        </>
      )}

      {doc && (
        <>
          <div className="mt-4 mb-1 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('practice.pages')}</div>
          <div className="flex items-center gap-2 text-[14px]">
            <span className="text-fg2">{t('split.from')}</span>
            <input type="number" inputMode="numeric" min={1} max={doc.pageCount} value={from} placeholder="1" onChange={(e) => setFrom(e.target.value)} className="h-10 w-20 rounded-[10px] bg-fill px-2 text-center tabular outline-none" aria-label={t('split.from')} />
            <span className="text-fg2">{t('split.to')}</span>
            <input type="number" inputMode="numeric" min={1} max={doc.pageCount} value={to} placeholder={String(doc.pageCount)} onChange={(e) => setTo(e.target.value)} className="h-10 w-20 rounded-[10px] bg-fill px-2 text-center tabular outline-none" aria-label={t('split.to')} />
            <span className="text-[12.5px] text-fg2">{t('practice.pagesHint')}</span>
          </div>
        </>
      )}
    </Sheet>
  );
}

function RecoverySheet({ open, minutes, onClose, onSave }: { open: boolean; minutes: number; onClose: () => void; onSave: (m: number) => void }) {
  const t = useT();
  const [v, setV] = useState(minutes);
  const [seeded, setSeeded] = useState(false);
  if (open !== seeded) { setSeeded(open); if (open) setV(minutes); }
  return (
    <Sheet open={open} onClose={onClose} title={t('practice.recovery')} width={400}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={() => { onSave(v); onClose(); }}>{t('common.save')}</Button></>}>
      <p className="mb-3 text-center text-[13.5px] text-fg2">{t('practice.recoveryHelp')}</p>
      <DurationWheel values={RECOVERY_MINUTES} value={v} onChange={setV} />
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------
// Session editor
// ---------------------------------------------------------------------------------------------
function SessionEditor({ session, onBack }: { session: PracticeSession; onBack: () => void }) {
  const t = useT();
  const p = usePractice();
  const lib = useLibrary();
  const [exSheet, setExSheet] = useState<{ item: Exercise | null; at: number } | null>(null);
  const [recSheet, setRecSheet] = useState<{ id: string | null; minutes: number; at: number } | null>(null);
  const [rename, setRename] = useState(false);
  const items = session.items;
  const save = (next: PracticeItem[]) => void p.saveSession({ ...session, items: next });
  const sortable = useSortable(items, (ids) => save(ids.map((id) => items.find((i) => i.id === id)!)));
  const insertAt = (item: PracticeItem, at: number) => { const n = [...items]; n.splice(at, 0, item); save(n); };
  const replace = (item: PracticeItem) => save(items.map((i) => (i.id === item.id ? item : i)));
  const plannedRecovery = items.reduce((a, i) => a + (i.kind === 'recovery' ? i.minutes : 0), 0);
  const running = p.run?.sessionId === session.id;

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-2 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-2">
        <IconButton label={t('common.back')} onClick={onBack}><Icon name="back" /></IconButton>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => setRename(true)} className="press flex max-w-full items-center gap-2 text-left">
            <h1 className="truncate text-[28px] font-bold tracking-tight">{session.title}</h1>
            <Icon name="rename" size={18} className="shrink-0 text-fg3" />
          </button>
          <div className="text-[13px] text-fg2">{plural(t, 'n.exercises', items.filter((i) => i.kind === 'exercise').length)} · {t('practice.plannedRecovery', { n: plannedRecovery })}</div>
        </div>
        <Button variant="primary" disabled={!items.length || (!!p.run && !running)} onClick={() => { if (!running) p.start(session.id); onBack(); }}>
          <Icon name="play" size={16} fill />{running ? t('practice.resume') : t('practice.start')}
        </Button>
      </header>

      <div className="scroll-y min-h-0 flex-1 px-6 pb-28">
        {!items.length ? (
          <EmptyState icon={<Icon name="practice" size={28} />} title={t('practice.emptySessionTitle')} text={t('practice.emptySessionText')} />
        ) : (
          <div ref={sortable.container} className="flex flex-col gap-2 pt-2">
            {items.map((it, i) => {
              const doc = it.kind === 'exercise' && it.docId ? lib.docs.find((d) => d.id === it.docId && !d.deleted) : null;
              const dragging = sortable.dragging === it.id;
              return (
                <div key={it.id} data-sort-row
                  className={cx('flex items-center gap-3 rounded-[16px] p-2 pr-1', it.kind === 'recovery' ? 'bg-accent-soft' : 'card', dragging ? 'z-10 shadow-[0_12px_32px_rgba(0,0,0,.16)]' : 'transition-transform duration-200')}
                  style={{ transform: `translateY(${sortable.offset(it.id)}px)` }}>
                  <span className="tabular w-6 text-center text-[13px] text-fg3">{i + 1}</span>
                  {it.kind === 'exercise' ? (
                    <button type="button" className="press flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setExSheet({ item: it, at: i })}>
                      {doc ? <DocThumb doc={doc} className="h-12 w-9 shrink-0" /> : <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded-[6px] bg-fill text-fg3"><Icon name="doc" size={18} /></div>}
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-medium">{it.title}</div>
                        <div className="truncate text-[12.5px] text-fg2">
                          {doc ? [doc.name !== it.title && doc.name, it.pageFrom && t('practice.pageRange', { from: it.pageFrom, to: it.pageTo ?? it.pageFrom })].filter(Boolean).join(' · ') || plural(t, 'n.pages', doc.pageCount)
                            : it.docId ? t('practice.docMissing') : t('practice.noScore')}
                        </div>
                      </div>
                    </button>
                  ) : (
                    <button type="button" className="press flex min-w-0 flex-1 items-center gap-3 text-left text-accent" onClick={() => setRecSheet({ id: it.id, minutes: it.minutes, at: i })}>
                      <div className="flex h-12 w-9 shrink-0 items-center justify-center"><Icon name="coffee" size={22} /></div>
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold">{t('practice.recovery')}</div>
                        <div className="text-[12.5px] opacity-80">{t('practice.minutes', { n: it.minutes })}</div>
                      </div>
                    </button>
                  )}
                  <Menu items={[
                    { label: t('practice.insertRecoveryAfter'), icon: <Icon name="coffee" size={18} />, onSelect: () => setRecSheet({ id: null, minutes: 5, at: i + 1 }) },
                    { label: t('practice.insertExerciseAfter'), icon: <Icon name="plus" size={18} />, onSelect: () => setExSheet({ item: null, at: i + 1 }) },
                    { label: t('practice.openScore'), icon: <Icon name="doc" size={18} />, hidden: !doc, onSelect: () => it.kind === 'exercise' && doc && useUi.getState().openReader({ docId: doc.id, range: it.pageFrom ? { from: it.pageFrom, to: it.pageTo ?? it.pageFrom } : null }) },
                    { label: t('practice.removeFromSession'), icon: <Icon name="trash" size={18} />, destructive: true, onSelect: () => save(items.filter((x) => x.id !== it.id)) },
                  ]} trigger={(toggle) => <IconButton label={t('common.more')} onClick={toggle} size={40}><Icon name="ellipsis" size={20} /></IconButton>} />
                  <button type="button" aria-label={t('practice.reorder')} className="flex h-11 w-9 cursor-grab items-center justify-center text-fg3" {...sortable.handle(it.id)}>
                    <Icon name="drag" size={20} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button variant="tinted" onClick={() => setExSheet({ item: null, at: items.length })}><Icon name="plus" size={18} />{t('practice.addExercise')}</Button>
          <Button variant="tinted" onClick={() => setRecSheet({ id: null, minutes: 5, at: items.length })}><Icon name="coffee" size={18} />{t('practice.addRecovery')}</Button>
        </div>
      </div>

      <ExerciseSheet open={!!exSheet} initial={exSheet?.item ?? null} onClose={() => setExSheet(null)}
        onSave={(e) => (exSheet?.item ? replace(e) : insertAt(e, exSheet!.at))} />
      <RecoverySheet open={!!recSheet} minutes={recSheet?.minutes ?? 5} onClose={() => setRecSheet(null)}
        onSave={(m) => (recSheet?.id ? replace({ id: recSheet.id, kind: 'recovery', minutes: m }) : insertAt({ id: uid(), kind: 'recovery', minutes: m }, recSheet!.at))} />
      <PromptSheet open={rename} title={t('practice.renameSession')} initial={session.title} confirm={t('common.save')} onClose={() => setRename(false)} onSubmit={(v) => void p.saveSession({ ...session, title: v })} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Running session
// ---------------------------------------------------------------------------------------------
function RecoveryScreen({ item, run, isNextAvailable, onNext }: { item: Extract<PracticeItem, { kind: 'recovery' }>; run: T.RunState; isNextAvailable: boolean; onNext: () => void }) {
  const t = useT();
  const p = usePractice();
  usePractice((s) => s.tick);
  const r = run.recovery?.itemId === item.id ? run.recovery : null;
  const now = Date.now();
  const total = item.minutes * 60000;
  const remaining = r ? T.recoveryRemaining(r, now) : total;
  const finished = run.done.includes(item.id);
  const skipped = run.skipped.includes(item.id) && !finished;
  const pct = total ? 1 - remaining / total : 1;
  const R = 118, C = 2 * Math.PI * R;

  return (
    <div className="flex flex-col items-center gap-5 py-4 text-center">
      <div>
        <div className="flex items-center justify-center gap-2 text-[22px] font-semibold text-accent"><Icon name="coffee" size={24} />{t('practice.recovery')}</div>
        <div className="mt-1 text-[14px] text-fg2">{t('practice.minutes', { n: item.minutes })}</div>
      </div>
      <div className="relative h-[268px] w-[268px]">
        <svg viewBox="0 0 268 268" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="134" cy="134" r={R} fill="none" stroke="var(--fill-2)" strokeWidth="10" />
          <circle cx="134" cy="134" r={R} fill="none" stroke="var(--accent)" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} className="transition-[stroke-dashoffset] duration-300" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="tabular text-[62px] leading-none font-semibold tracking-tight" aria-live="off">{finished ? '0:00' : clock(remaining)}</div>
          <div className="mt-2 text-[13px] font-medium text-fg2">
            {finished ? t('practice.recoveryCompleted') : skipped ? t('practice.skipped') : !r ? t('practice.notStarted') : r.since == null ? t('practice.paused') : t('practice.studyPaused')}
          </div>
        </div>
      </div>
      {finished || skipped ? (
        <Button variant="primary" size="lg" disabled={!isNextAvailable} onClick={onNext}>{t('practice.nextExercise')}<Icon name="chevronRight" size={18} /></Button>
      ) : !r ? (
        <div className="flex items-center gap-3">
          <Button variant="primary" size="lg" className="min-w-[180px]" onClick={() => p.update((s, now) => T.startRecovery(s, item.id, item.minutes * 60000, now))}><Icon name="play" size={18} fill />{t('practice.startRecovery')}</Button>
          <Button size="lg" onClick={() => p.update((s, now) => T.skipRecovery(s, item.id, now))}><Icon name="skip" size={18} />{t('practice.skip')}</Button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <Button variant="tinted" size="lg" className="min-w-[160px]" onClick={() => p.update((s, now) => (r.since == null ? T.resumeRecovery(s, now) : T.pauseRecovery(s, now)))}>
            <Icon name={r.since == null ? 'play' : 'pause'} size={18} fill />{r.since == null ? t('practice.resumeRecovery') : t('practice.pause')}
          </Button>
          <Button size="lg" onClick={() => p.update((s, now) => T.skipRecovery(s, item.id, now))}><Icon name="skip" size={18} />{t('practice.skip')}</Button>
        </div>
      )}
    </div>
  );
}

function Runner({ session, onEdit }: { session: PracticeSession; onEdit: () => void }) {
  const t = useT();
  const p = usePractice();
  usePractice((s) => s.tick);
  const lib = useLibrary();
  const ui = useUi();
  const run = p.run!;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const items = session.items;
  const cur = Math.min(run.current, Math.max(0, items.length - 1));
  const item = items[cur];
  const now = Date.now();
  const studyRunning = run.studySince != null;
  const go = (i: number) => p.update((s) => ({ ...s, current: Math.max(0, Math.min(items.length - 1, i)) }));
  const nextIndex = cur + 1 < items.length ? cur + 1 : -1;

  const openExercise = (it: Exercise) => {
    const doc = it.docId ? lib.docs.find((d) => d.id === it.docId && !d.deleted) : null;
    if (doc) ui.openReader({ docId: doc.id, range: it.pageFrom ? { from: it.pageFrom, to: it.pageTo ?? it.pageFrom } : null, fromPractice: true });
  };

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 px-6 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-3">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold tracking-wide text-accent uppercase">{t('practice.inProgress')}</div>
            <h1 className="truncate text-[28px] font-bold tracking-tight">{session.title}</h1>
          </div>
          <Button size="sm" onClick={onEdit}><Icon name="rename" size={15} />{t('common.edit')}</Button>
          <Button size="sm" variant="danger" onClick={() => setConfirmEnd(true)}>{t('practice.finish')}</Button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="card flex items-center gap-3 rounded-[20px] p-4">
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('practice.studyTime')}</div>
              <div className={cx('tabular text-[40px] leading-tight font-semibold tracking-tight', !studyRunning && 'text-fg2')}>{clock(T.studyMs(run, now), true)}</div>
              <div className="text-[12.5px] text-fg2">{studyRunning ? t('practice.running') : run.recovery?.since != null ? t('practice.pausedForRecovery') : t('practice.paused')}</div>
            </div>
            <IconButton label={studyRunning ? t('practice.pause') : t('practice.resume')} size={52} className={studyRunning ? 'bg-fill' : 'bg-accent text-white'}
              disabled={run.recovery?.since != null}
              onClick={() => p.update((s, n) => (s.studySince != null ? T.pauseStudy(s, n) : T.resumeStudy(s, n)))}>
              <Icon name={studyRunning ? 'pause' : 'play'} size={22} fill />
            </IconButton>
          </div>
          <div className="card rounded-[20px] p-4">
            <div className="text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('practice.recoveryTime')}</div>
            <div className="tabular text-[40px] leading-tight font-semibold tracking-tight text-accent">{clock(T.recoveryMs(run, now), true)}</div>
            <div className="text-[12.5px] text-fg2">{t('practice.progress', { done: run.done.length, total: items.length })}</div>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-4 px-6 pb-6 max-[900px]:flex-col">
        {/* Timeline */}
        <ol className="scroll-y card shrink-0 rounded-[20px] p-2 min-[901px]:w-[300px] max-[900px]:max-h-[180px]">
          {items.map((it, i) => {
            const done = run.done.includes(it.id);
            return (
              <li key={it.id}>
                <button type="button" onClick={() => go(i)} className={cx('press flex w-full items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-left', i === cur && 'bg-accent-soft')}>
                  <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', done ? 'bg-success text-white' : it.kind === 'recovery' ? 'bg-accent-soft text-accent' : 'bg-fill text-fg2')}>
                    {done ? <Icon name="check" size={13} strokeWidth={3} /> : it.kind === 'recovery' ? <Icon name="coffee" size={13} /> : i + 1}
                  </span>
                  <span className={cx('min-w-0 flex-1 truncate text-[14px]', i === cur && 'font-semibold', it.kind === 'recovery' && 'text-accent')}>
                    {it.kind === 'exercise' ? it.title : `${t('practice.recovery')} · ${t('practice.minutes', { n: it.minutes })}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* Current item */}
        <section className="card scroll-y flex min-h-0 flex-1 flex-col rounded-[24px] p-6">
          {!item ? <EmptyState icon={<Icon name="practice" size={28} />} title={t('practice.emptySessionTitle')} /> : item.kind === 'recovery' ? (
            <RecoveryScreen key={item.id} item={item} run={run} isNextAvailable={nextIndex >= 0} onNext={() => go(nextIndex)} />
          ) : (() => {
            const doc = item.docId ? lib.docs.find((d) => d.id === item.docId && !d.deleted) : null;
            const done = run.done.includes(item.id);
            return (
              <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
                <div className="text-[13px] font-semibold tracking-wide text-fg2 uppercase">{t('practice.exerciseN', { n: cur + 1, total: items.length })}</div>
                {doc && <button type="button" onClick={() => openExercise(item)} className="press"><DocThumb doc={doc} className="h-[200px] w-[150px]" /></button>}
                <div>
                  <h2 className="text-[26px] font-semibold tracking-tight">{item.title}</h2>
                  {doc && <p className="mt-1 text-[14px] text-fg2">{[doc.name !== item.title && doc.name, item.pageFrom && t('practice.pageRange', { from: item.pageFrom, to: item.pageTo ?? item.pageFrom })].filter(Boolean).join(' · ')}</p>}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {doc && <Button variant="tinted" size="lg" onClick={() => openExercise(item)}><Icon name="doc" size={18} />{t('practice.openScore')}</Button>}
                  <Button variant={done ? 'secondary' : 'primary'} size="lg" onClick={() => {
                    p.update((s) => (done ? T.uncompleteItem(s, item.id) : T.completeItem(s, item.id)));
                    if (!done && nextIndex >= 0) go(nextIndex);
                  }}>
                    <Icon name="check" size={18} />{done ? t('practice.markNotDone') : nextIndex >= 0 ? t('practice.doneNext') : t('practice.done')}
                  </Button>
                </div>
              </div>
            );
          })()}
          {item && (
            <div className="mt-4 flex justify-between">
              <Button variant="plain" disabled={cur === 0} onClick={() => go(cur - 1)}><Icon name="chevronLeft" size={18} />{t('practice.previous')}</Button>
              <Button variant="plain" disabled={nextIndex < 0} onClick={() => go(nextIndex)}>{t('practice.next')}<Icon name="chevronRight" size={18} /></Button>
            </div>
          )}
        </section>
      </div>
      <ConfirmSheet open={confirmEnd} title={t('practice.finishTitle')} message={t('practice.finishMessage')} confirm={t('practice.finish')} onClose={() => setConfirmEnd(false)} onConfirm={() => void p.finish()} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Summary & history
// ---------------------------------------------------------------------------------------------
function LogDetails({ log }: { log: PracticeLog }) {
  const t = useT();
  const lang = useSettings((s) => s.lang);
  const stat = (label: string, value: string, accent?: boolean) => (
    <div className="card rounded-[18px] p-4">
      <div className="text-[12px] font-semibold tracking-wide text-fg2 uppercase">{label}</div>
      <div className={cx('tabular mt-1 text-[28px] font-semibold tracking-tight', accent && 'text-accent')}>{value}</div>
    </div>
  );
  return (
    <div>
      <div className="mb-3 text-[14px] text-fg2">{date(log.startedAt, lang)} · {new Intl.DateTimeFormat(lang, { timeStyle: 'short' }).format(log.startedAt)}–{new Intl.DateTimeFormat(lang, { timeStyle: 'short' }).format(log.endedAt)}</div>
      <div className="grid grid-cols-2 gap-3">
        {stat(t('summary.study'), clock(log.studyMs, true), true)}
        {stat(t('summary.recovery'), clock(log.recoveryMs, true))}
        {stat(t('summary.exercises'), `${log.exercisesCompleted} / ${log.exercisesTotal}`)}
        {stat(t('summary.recoveries'), `${log.recoveriesCompleted} / ${log.recoveriesTotal}`)}
        {stat(t('summary.duration'), clock(log.endedAt - log.startedAt, true))}
        {stat(t('summary.date'), new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(log.startedAt))}
      </div>
    </div>
  );
}

function History() {
  const t = useT();
  const p = usePractice();
  const lang = useSettings((s) => s.lang);
  const [open, setOpen] = useState<PracticeLog | null>(null);
  const logs = p.logs.filter((l) => !l.deleted).sort((a, b) => b.startedAt - a.startedAt);
  const week = logs.filter((l) => l.startedAt > Date.now() - 7 * 86400000).reduce((a, l) => a + l.studyMs, 0);
  if (!logs.length) return <EmptyState icon={<Icon name="history" size={28} />} title={t('history.emptyTitle')} text={t('history.emptyText')} />;
  return (
    <>
      <div className="card mb-4 flex items-center justify-between rounded-[18px] p-4">
        <span className="text-[14px] text-fg2">{t('history.week')}</span>
        <span className="tabular text-[22px] font-semibold text-accent">{duration(week)}</span>
      </div>
      <div className="card flex flex-col rounded-[18px] p-1.5 [&>*+*]:hairline-t">
        {logs.map((l) => (
          <button key={l.id} type="button" onClick={() => setOpen(l)} className="press flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-left">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name="timer" size={20} /></div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium">{l.title}</div>
              <div className="text-[12.5px] text-fg2">{dateTime(l.startedAt, lang)}</div>
            </div>
            <div className="text-right">
              <div className="tabular text-[15px] font-semibold">{duration(l.studyMs)}</div>
              <div className="tabular text-[12px] text-fg2">+ {duration(l.recoveryMs)} {t('history.rec')}</div>
            </div>
          </button>
        ))}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ''} width={520}
        footer={<Button variant="danger" onClick={() => { void p.deleteLog(open!.id); setOpen(null); }}><Icon name="trash" size={16} />{t('common.delete')}</Button>}>
        {open && <LogDetails log={open} />}
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Practice section
// ---------------------------------------------------------------------------------------------
export function PracticeView() {
  const t = useT();
  const p = usePractice();
  const [tab, setTab] = useState<'sessions' | 'history'>('sessions');
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDel, setConfirmDel] = useState<PracticeSession | null>(null);
  const sessions = useMemo(() => p.sessions.filter((s) => !s.deleted).sort((a, b) => b.updatedAt - a.updatedAt), [p.sessions]);
  const editSession = sessions.find((s) => s.id === editing);
  const runSession = p.run ? p.sessions.find((s) => s.id === p.run!.sessionId) : null;

  if (editSession) return <SessionEditor session={editSession} onBack={() => setEditing(null)} />;
  if (p.run && runSession && !runSession.deleted) return <Runner session={runSession} onEdit={() => setEditing(runSession.id)} />;

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-end justify-between gap-3 px-7 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-3">
        <h1 className="text-[32px] font-bold tracking-tight">{t('nav.practice')}</h1>
        <Button variant="primary" size="sm" className="h-10 px-4" onClick={() => setCreating(true)}><Icon name="plus" size={18} />{t('practice.newSession')}</Button>
      </header>
      <div className="px-7 pb-3"><Segmented className="max-w-[360px]" value={tab} onChange={setTab} options={[{ value: 'sessions', label: t('practice.sessions') }, { value: 'history', label: t('practice.history') }]} /></div>
      <div className="scroll-y min-h-0 flex-1 px-7 pb-24">
        {tab === 'history' ? <History /> : !sessions.length ? (
          <EmptyState icon={<Icon name="practice" size={28} />} title={t('practice.emptyTitle')} text={t('practice.emptyText')}
            action={<Button variant="primary" onClick={() => setCreating(true)}><Icon name="plus" size={18} />{t('practice.newSession')}</Button>} />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
            {sessions.map((s) => {
              const ex = s.items.filter((i) => i.kind === 'exercise').length;
              const rec = s.items.filter((i) => i.kind === 'recovery');
              return (
                <div key={s.id} className="card flex flex-col rounded-[20px] p-4">
                  <button type="button" className="press min-w-0 text-left" onClick={() => setEditing(s.id)}>
                    <div className="truncate text-[18px] font-semibold">{s.title}</div>
                    <div className="mt-0.5 text-[13px] text-fg2">{plural(t, 'n.exercises', ex)} · {t('practice.recoveriesCount', { n: rec.length, min: rec.reduce((a, r) => a + (r.kind === 'recovery' ? r.minutes : 0), 0) })}</div>
                  </button>
                  <div className="no-scrollbar scroll-x my-3 flex gap-1">
                    {s.items.slice(0, 14).map((i) => <span key={i.id} className={cx('h-2 shrink-0 rounded-full', i.kind === 'recovery' ? 'w-5 bg-sky' : 'w-8 bg-accent')} />)}
                  </div>
                  <div className="mt-auto flex items-center gap-2">
                    <Button variant="primary" size="sm" disabled={!s.items.length || !!p.run} onClick={() => p.start(s.id)}><Icon name="play" size={14} fill />{t('practice.start')}</Button>
                    <Button size="sm" onClick={() => setEditing(s.id)}>{t('common.edit')}</Button>
                    <div className="flex-1" />
                    <IconButton label={t('common.delete')} size={36} className="text-fg2" onClick={() => setConfirmDel(s)}><Icon name="trash" size={18} /></IconButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <PromptSheet open={creating} title={t('practice.newSession')} initial="" placeholder={t('practice.sessionPlaceholder')} confirm={t('common.create')} onClose={() => setCreating(false)}
        onSubmit={async (v) => { const s = await p.createSession(v); setEditing(s.id); }} />
      <ConfirmSheet open={!!confirmDel} title={t('practice.deleteTitle', { name: confirmDel?.title ?? '' })} message={t('practice.deleteMessage')} confirm={t('common.delete')} destructive onClose={() => setConfirmDel(null)} onConfirm={() => void p.deleteSession(confirmDel!.id)} />
      <Sheet open={!!p.summary} onClose={p.closeSummary} title={t('summary.title')} width={520} footer={<Button variant="primary" onClick={p.closeSummary}>{t('common.done')}</Button>}>
        {p.summary && <LogDetails log={p.summary} />}
      </Sheet>
    </div>
  );
}
