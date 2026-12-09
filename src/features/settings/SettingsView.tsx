import { useEffect, useRef, useState } from 'react';
import { Icon, Logo } from '@/ui/Icons';
import { Button, ConfirmSheet, Group, Row, Segmented, Slider, StepButton, TextInput, Toggle, cx } from '@/ui/controls';
import { useT, plural, type TKey } from '@/i18n';
import { useSettings, defaultSettings } from '@/store/settings';
import { useLibrary, DEFAULT_FOLDERS } from '@/store/library';
import { useUi } from '@/store/ui';
import { db, requestPersistence, type Conflict } from '@/lib/db';
import { bytes, dateTime } from '@/lib/format';
import { saveFile } from '@/lib/share';
import { localChanged } from '@/lib/events';
import { TIME_SIGS } from '@/features/tools/meter';
import { useMetronome } from '@/features/tools/metronome';
import { REF_MAX, REF_MIN } from '@/features/tools/TunerPanel';
import { FolderIcon } from '@/features/library/FolderSheet';
import { useItemActions } from '@/features/library/actions';
import { liveFolders, sortFolders } from '@/features/library/select';
import { useSync } from '@/sync/syncStore';
import { cloudConfig, cloudConfigFromEnv, saveCloudConfig } from '@/sync/cloud';
import { createBackup, lastBackupAt, restoreBackup } from '@/sync/backup';
import { usePractice } from '@/features/practice/practiceStore';
import { tr } from '@/i18n';

const keyLabel = (k: string) => ({ ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', ' ': 'Space', PageDown: 'Page Down', PageUp: 'Page Up', Enter: '⏎ Enter' } as Record<string, string>)[k] ?? k;

function KeyList({ keys, onChange }: { keys: string[]; onChange: (k: string[]) => void }) {
  const t = useT();
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!listening) return;
    const h = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key !== 'Escape' && !keys.includes(e.key)) onChange([...keys, e.key]);
      setListening(false);
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [listening, keys, onChange]);
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {keys.map((k) => (
        <span key={k} className="flex h-8 items-center gap-1 rounded-full bg-fill pr-1 pl-3 text-[13px] font-medium">
          {keyLabel(k)}
          <button type="button" aria-label={t('common.remove')} onClick={() => onChange(keys.filter((x) => x !== k))} className="press flex h-6 w-6 items-center justify-center rounded-full text-fg2 hover:bg-fill2"><Icon name="close" size={12} /></button>
        </span>
      ))}
      <button type="button" onClick={() => setListening(!listening)} className={cx('press h-8 rounded-full px-3 text-[13px] font-semibold', listening ? 'animate-pulse bg-accent text-white' : 'bg-accent-soft text-accent')}>
        {listening ? t('pedal.pressNow') : t('pedal.add')}
      </button>
    </div>
  );
}

function PedalTester() {
  const t = useT();
  const s = useSettings();
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => setLast(e.key);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const action = last == null ? null : s.pedalNext.includes(last) ? t('pedal.next') : s.pedalPrev.includes(last) ? t('pedal.prev') : t('pedal.unassigned');
  return <Row label={t('pedal.test')} hint={t('pedal.testHint')}><span className="text-[14px] text-fg2">{last ? `${keyLabel(last)} → ${action}` : '—'}</span></Row>;
}

function CloudSection() {
  const t = useT();
  const lang = useSettings((s) => s.lang);
  const sync = useSync();
  const toast = useUi((s) => s.toast);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const conf = cloudConfig();
  const [url, setUrl] = useState(conf?.url ?? '');
  const [key, setKey] = useState(conf?.anonKey ?? '');
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  useEffect(() => { void db().then((d) => d.getAll('conflicts')).then(setConflicts); }, [sync.conflicts]);

  const act = async (fn: () => Promise<string | null>, ok?: string) => {
    setBusy(true); setMsg(null);
    const err = await fn();
    setBusy(false);
    if (err) setMsg(err); else if (ok) toast({ kind: 'success', text: ok });
  };

  const resolveConflict = async (c: Conflict, useOther: boolean) => {
    const d = await db();
    if (useOther) {
      const cur = await d.get(c.entity as 'folders', c.recordId);
      await d.put(c.entity as 'folders', { ...(c.remote as object), rev: cur?.rev ?? 0, dirty: true, updatedAt: Date.now() } as never);
      await useLibrary.getState().reload();
      await usePractice.getState().reload();
    }
    await d.delete('conflicts', c.id);
    localChanged();
    setConflicts(await d.getAll('conflicts'));
    void sync.refreshCounts();
  };

  const statusText: Record<string, TKey> = { disabled: 'sync.disabled', signedOut: 'sync.signedOut', offline: 'sync.offline', syncing: 'sync.syncing', synced: 'sync.synced', error: 'sync.error' };

  if (!conf) {
    return (
      <Group title={t('settings.cloud')} footer={t('cloud.configHelp')}>
        <Row label={t('cloud.notConfigured')} hint={t('cloud.notConfiguredHint')} />
        <div className="flex flex-col gap-2 py-3">
          <TextInput value={url} onChange={setUrl} placeholder="https://xxxx.supabase.co" label={t('cloud.url')} />
          <TextInput value={key} onChange={setKey} placeholder={t('cloud.anonKey')} label={t('cloud.anonKey')} />
          <Button variant="tinted" size="sm" disabled={!/^https:\/\//.test(url.trim()) || key.trim().length < 20} onClick={() => { saveCloudConfig({ url: url.trim(), anonKey: key.trim() }); location.reload(); }}>{t('cloud.connect')}</Button>
        </div>
      </Group>
    );
  }

  return (
    <>
      <Group title={t('settings.cloud')}>
        {sync.email ? (
          <>
            <Row label={sync.email} hint={t('cloud.signedIn')}><Button size="sm" onClick={() => void sync.signOut()}>{t('cloud.signOut')}</Button></Row>
          </>
        ) : (
          <div className="flex flex-col gap-2 py-3">
            <p className="text-[13.5px] text-fg2">{t('cloud.intro')}</p>
            <TextInput value={email} onChange={setEmail} placeholder={t('cloud.email')} label={t('cloud.email')} />
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t('cloud.password')} aria-label={t('cloud.password')} autoComplete="current-password"
              className="h-11 w-full rounded-[12px] bg-fill px-3.5 text-[16px] outline-none placeholder:text-fg3 focus:ring-2 focus:ring-accent/40" />
            {msg && <p className="text-[13px] text-danger">{msg}</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" disabled={busy || !email || pw.length < 6} onClick={() => void act(() => sync.signIn(email, pw))}>{t('cloud.signIn')}</Button>
              <Button size="sm" disabled={busy || !email || pw.length < 6} onClick={() => void act(async () => { const r = await sync.signUp(email, pw); return r.error ?? (r.confirm ? (toast({ kind: 'info', text: t('cloud.confirmEmail') }), null) : null); })}>{t('cloud.signUp')}</Button>
              <Button variant="plain" size="sm" disabled={busy || !email} onClick={() => void act(() => sync.resetPassword(email), t('cloud.resetSent'))}>{t('cloud.forgot')}</Button>
            </div>
          </div>
        )}
        {!cloudConfigFromEnv() && <Row label={t('cloud.server')} hint={conf.url}><Button size="sm" variant="plain" onClick={() => { saveCloudConfig(null); location.reload(); }}>{t('cloud.disconnect')}</Button></Row>}
      </Group>
      <Group title={t('settings.sync')}>
        <Row label={t(statusText[sync.status])} hint={sync.error ?? (sync.lastSyncAt ? t('sync.last', { when: dateTime(sync.lastSyncAt, lang) }) : t('sync.never'))}>
          <span className={cx('flex h-8 w-8 items-center justify-center rounded-full', sync.status === 'synced' ? 'bg-success/15 text-success' : sync.status === 'error' ? 'bg-danger/15 text-danger' : 'bg-fill text-fg2')}>
            <Icon name={sync.status === 'offline' || sync.status === 'signedOut' ? 'cloudOff' : sync.status === 'error' ? 'warning' : sync.status === 'syncing' ? 'sync' : 'cloud'} size={18} className={sync.status === 'syncing' ? 'animate-spin' : ''} />
          </span>
        </Row>
        <Row label={t('sync.pending')}><span className="text-[15px] text-fg2 tabular">{sync.pending}</span></Row>
        {sync.email && <Row label={t('sync.now')}><Button size="sm" variant="tinted" disabled={sync.status === 'syncing'} onClick={() => void sync.syncNow()}><Icon name="sync" size={16} />{t('sync.now')}</Button></Row>}
      </Group>
      {conflicts.length > 0 && (
        <Group title={t('sync.conflicts')} footer={t('sync.conflictsHelp')}>
          {conflicts.map((c) => {
            const name = (r: unknown) => String((r as { name?: string; title?: string }).name ?? (r as { title?: string }).title ?? c.recordId);
            return (
              <div key={c.id} className="py-3">
                <div className="text-[14px] font-medium">{t(`entity.${c.entity}` as TKey)} · {dateTime(c.at, lang)}</div>
                <div className="mt-1 text-[13px] text-fg2">{t('sync.kept')}: <b className="text-fg">{name(c.local)}</b> · {t('sync.other')}: <b className="text-fg">{name(c.remote)}</b></div>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" onClick={() => void resolveConflict(c, false)}>{t('sync.keepCurrent')}</Button>
                  <Button size="sm" variant="tinted" onClick={() => void resolveConflict(c, true)}>{t('sync.useOther')}</Button>
                </div>
              </div>
            );
          })}
        </Group>
      )}
    </>
  );
}

function BackupSection() {
  const t = useT();
  const lang = useSettings((s) => s.lang);
  const toast = useUi((s) => s.toast);
  const sync = useSync();
  const [last, setLast] = useState<number | null>(null);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { void lastBackupAt().then((v) => setLast(v ?? null)); }, [busy]);
  const doExport = async () => {
    setBusy('export');
    try {
      const blob = await createBackup();
      const day = new Date().toISOString().slice(0, 10);
      const r = await saveFile(blob, `Classico-backup-${day}.zip`);
      if (r !== 'cancelled') toast({ kind: 'success', text: t('backup.created') });
    } catch (e) { console.error(e); toast({ kind: 'error', text: t('backup.failed') }); } finally { setBusy(null); }
  };
  const doImport = async (f: File) => {
    setBusy('import');
    try {
      const r = await restoreBackup(f);
      await useLibrary.getState().reload();
      await usePractice.getState().reload();
      toast({ kind: 'success', text: t('backup.restored', { docs: r.docs, folders: r.folders }) });
    } catch (e) { console.error(e); toast({ kind: 'error', text: t('backup.invalid') }); } finally { setBusy(null); }
  };
  return (
    <Group title={t('settings.backup')} footer={t('backup.help')}>
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void doImport(f); }} />
      <Row label={t('backup.lastLocal')} hint={last ? dateTime(last, lang) : t('backup.never')}><Button size="sm" variant="tinted" disabled={!!busy} onClick={() => void doExport()}>{busy === 'export' ? t('backup.creating') : t('backup.create')}</Button></Row>
      <Row label={t('backup.restore')} hint={t('backup.restoreHint')}><Button size="sm" disabled={!!busy} onClick={() => input.current?.click()}>{busy === 'import' ? t('backup.restoring') : t('backup.choose')}</Button></Row>
      <Row label={t('backup.lastCloud')} hint={sync.lastSyncAt ? dateTime(sync.lastSyncAt, lang) : sync.status === 'disabled' || sync.status === 'signedOut' ? t('backup.cloudOff') : t('backup.never')} />
    </Group>
  );
}

function StorageSection() {
  const t = useT();
  const docs = useLibrary((s) => s.docs);
  const [est, setEst] = useState<{ usage?: number; quota?: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    void navigator.storage?.estimate?.().then(setEst).catch(() => {});
    void navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
  }, []);
  const lib = docs.filter((d) => !d.deleted);
  const unique = new Map(lib.map((d) => [d.fileId, d.size]));
  const total = [...unique.values()].reduce((a, b) => a + b, 0);
  return (
    <Group title={t('settings.storage')} footer={t('storage.help')}>
      <Row label={t('storage.library')} hint={plural(t, 'n.docs', lib.length)}><span className="text-[15px] text-fg2 tabular">{bytes(total)}</span></Row>
      {est?.usage != null && <Row label={t('storage.used')} hint={est.quota ? t('storage.available', { n: bytes(est.quota) }) : undefined}><span className="text-[15px] text-fg2 tabular">{bytes(est.usage)}</span></Row>}
      <Row label={t('storage.persistent')} hint={t('storage.persistentHint')}>
        {persisted ? <span className="text-[14px] font-medium text-success">{t('storage.protected')}</span>
          : <Button size="sm" variant="tinted" onClick={() => void requestPersistence().then(setPersisted)}>{t('storage.protect')}</Button>}
      </Row>
    </Group>
  );
}

function FoldersSection() {
  const t = useT();
  const lib = useLibrary();
  const actions = useItemActions();
  const roots = sortFolders(liveFolders(lib.folders).filter((f) => !f.parentId), 'manual');
  const missing = DEFAULT_FOLDERS.filter((k) => !liveFolders(lib.folders).some((f) => f.name === tr(k)));
  return (
    <Group title={t('settings.folders')}>
      {roots.map((f) => (
        <Row key={f.id} label={<span className="flex items-center gap-3"><FolderIcon color={f.color} emoji={f.emoji} size={30} />{f.name}</span>}>
          <div className="flex gap-1">
            {actions.folderMenu(f).slice(1).map((m) => (
              <button key={m.label} type="button" aria-label={m.label} title={m.label} onClick={m.onSelect} className={cx('press flex h-9 w-9 items-center justify-center rounded-full hover:bg-fill', m.destructive ? 'text-danger' : 'text-fg2')}>{m.icon}</button>
            ))}
          </div>
        </Row>
      ))}
      {missing.length > 0 && (
        <Row label={t('folder.restoreDefaults')} hint={missing.map((k) => tr(k)).join(', ')}>
          <Button size="sm" variant="tinted" onClick={() => missing.forEach((k) => void lib.createFolder({ name: tr(k), parentId: null }))}>{t('common.add')}</Button>
        </Row>
      )}
      {actions.sheets}
    </Group>
  );
}

export function SettingsView() {
  const t = useT();
  const s = useSettings();
  const m = useMetronome();
  const [reset, setReset] = useState(false);
  const setRef = (v: number) => s.set({ tunerRef: Math.round(Math.min(REF_MAX, Math.max(REF_MIN, v)) * 10) / 10 });

  return (
    <div className="scroll-y h-full">
      <header className="px-7 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-3"><h1 className="text-[32px] font-bold tracking-tight">{t('nav.settings')}</h1></header>
      <div className="mx-auto max-w-[720px] px-5 pb-24">
        <Group title={t('settings.general')}>
          <Row label={<span className="flex items-center gap-2"><Icon name="globe" size={18} className="text-fg2" />{t('settings.language')}</span>}>
            <Segmented className="w-[220px]" value={s.lang} onChange={(v) => s.set({ lang: v })} options={[{ value: 'it', label: 'Italiano' }, { value: 'en', label: 'English' }]} />
          </Row>
          <Row label={<span className="flex items-center gap-2"><Icon name="palette" size={18} className="text-fg2" />{t('settings.appearance')}</span>}>
            <Segmented className="w-[280px]" value={s.theme} onChange={(v) => s.set({ theme: v })} options={[{ value: 'light', label: t('theme.light') }, { value: 'dark', label: t('theme.dark') }, { value: 'system', label: t('theme.system') }]} />
          </Row>
        </Group>

        <Group title={t('settings.reading')}>
          <Row label={t('settings.defaultView')} hint={t('settings.defaultViewHint')}>
            <Segmented className="w-[240px]" value={s.defaultView} onChange={(v) => s.set({ defaultView: v })} options={[{ value: 'single', label: t('view.single') }, { value: 'double', label: t('view.double') }]} />
          </Row>
          <Row label={t('settings.tapToTurn')} hint={t('settings.tapToTurnHint')}><Toggle checked={s.tapToTurn} onChange={(v) => s.set({ tapToTurn: v })} /></Row>
          <Row label={t('settings.swipeToTurn')}><Toggle checked={s.swipeToTurn} onChange={(v) => s.set({ swipeToTurn: v })} /></Row>
          <Row label={t('settings.pageAnimation')} hint={t('settings.pageAnimationHint')}><Toggle checked={s.pageAnimation} onChange={(v) => s.set({ pageAnimation: v })} /></Row>
        </Group>

        <Group title={t('settings.pedal')} footer={t('pedal.help')}>
          <Row label={t('pedal.next')}><KeyList keys={s.pedalNext} onChange={(k) => s.set({ pedalNext: k })} /></Row>
          <Row label={t('pedal.prev')}><KeyList keys={s.pedalPrev} onChange={(k) => s.set({ pedalPrev: k })} /></Row>
          <PedalTester />
          <Row label={t('pedal.reset')}><Button size="sm" variant="plain" onClick={() => s.set({ pedalNext: defaultSettings().pedalNext, pedalPrev: defaultSettings().pedalPrev })}>{t('common.reset')}</Button></Row>
        </Group>

        <Group title={t('settings.metronome')}>
          <Row label={t('metro.volume')}><div className="flex w-[220px] items-center gap-2"><Slider label={t('metro.volume')} value={Math.round(m.volume * 100)} min={0} max={100} onChange={(v) => m.setVolume(v / 100)} /><span className="w-10 text-right text-[13px] text-fg2 tabular">{Math.round(m.volume * 100)}%</span></div></Row>
          <Row label={t('metro.timeSig')}>
            <select value={m.sig} onChange={(e) => m.setSig(e.target.value as typeof m.sig)} aria-label={t('metro.timeSig')} className="h-9 rounded-[10px] bg-fill px-3 text-[15px] outline-none">
              {TIME_SIGS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Row>
          <Row label={t('metro.defaultTempo')}><span className="text-[15px] text-fg2 tabular">{m.bpm} BPM</span></Row>
        </Group>

        <Group title={t('settings.tuner')}>
          <Row label={t('tuner.reference')} hint={t('tuner.referenceHint')}>
            <div className="flex items-center gap-2">
              <StepButton dir={-1} size={36} label={t('tuner.refDown')} onStep={(d) => setRef(s.tunerRef + d)} />
              <span className="w-[84px] text-center text-[16px] font-semibold tabular">{s.tunerRef} Hz</span>
              <StepButton dir={1} size={36} label={t('tuner.refUp')} onStep={(d) => setRef(s.tunerRef + d)} />
            </div>
          </Row>
        </Group>

        <Group title={t('settings.annotations')} footer={t('ink.pencilNote')}>
          <Row label={t('ink.fingerDrawing')} hint={t('ink.fingerHint')}><Toggle checked={s.fingerDrawing} onChange={(v) => s.set({ fingerDrawing: v })} /></Row>
          <Row label={t('ink.eraserMode')}><Segmented className="w-[240px]" value={s.eraserMode} onChange={(v) => s.set({ eraserMode: v })} options={[{ value: 'stroke', label: t('ink.eraseStroke') }, { value: 'partial', label: t('ink.erasePartial') }]} /></Row>
        </Group>

        <FoldersSection />
        <CloudSection />
        <BackupSection />
        <StorageSection />

        <Group title={t('settings.about')}>
          <Row label={<span className="flex items-center gap-3"><Logo size={34} />Classico</span>} hint={`${t('about.tagline')} · v${__APP_VERSION__}`} />
          <Row label={t('settings.resetSettings')}><Button size="sm" variant="plain" className="text-danger" onClick={() => setReset(true)}>{t('common.reset')}</Button></Row>
        </Group>
      </div>
      <ConfirmSheet open={reset} title={t('settings.resetSettings')} message={t('settings.resetMessage')} confirm={t('common.reset')} destructive onClose={() => setReset(false)}
        onConfirm={() => { const keep = { lang: s.lang }; s.set({ ...defaultSettings(), ...keep }); }} />
    </div>
  );
}
