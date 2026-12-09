import { create } from 'zustand';
import { db, kvGet, kvSet } from '@/lib/db';
import { uid } from '@/lib/id';
import { localChanged } from '@/lib/events';
import { audioContext } from '@/lib/audio';
import type { PracticeItem, PracticeLog, PracticeSession } from '@/lib/types';
import { tr } from '@/i18n';
import { useUi } from '@/store/ui';
import * as T from './timer';

export const RECOVERY_MINUTES = [0, 5, 10, 15, 30, 45, 60];

interface PracticeState {
  loaded: boolean;
  sessions: PracticeSession[];
  logs: PracticeLog[];
  run: T.RunState | null;
  /** Last finished run (summary screen). */
  summary: PracticeLog | null;
  /** Changes 4× per second while a run is active (drives the clocks). */
  tick: number;
  load: () => Promise<void>;
  reload: () => Promise<void>;
  createSession: (title: string) => Promise<PracticeSession>;
  saveSession: (s: PracticeSession) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  deleteLog: (id: string) => Promise<void>;
  studyMs: () => number;
  recoveryMs: () => number;
  start: (sessionId: string) => void;
  update: (fn: (s: T.RunState, now: number) => T.RunState) => void;
  finish: () => Promise<PracticeLog | null>;
  discard: () => void;
  closeSummary: () => void;
}

const RUN_KEY = 'practiceRun';
let ticker = 0;

/** Gentle two-note chime at the end of a recovery. */
function chime() {
  try {
    const ctx = audioContext();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const t = ctx.currentTime + i * 0.22;
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      o.connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + 1);
    });
  } catch { /* audio unavailable */ }
}

export const usePractice = create<PracticeState>((set, get) => {
  const persistRun = (run: T.RunState | null) => void kvSet(RUN_KEY, run);

  const startTicker = () => {
    clearInterval(ticker);
    ticker = window.setInterval(() => {
      const { run } = get();
      if (!run) { clearInterval(ticker); return; }
      const settled = T.settle(run, Date.now());
      if (settled !== run) {
        set({ run: settled });
        persistRun(settled);
        chime();
        useUi.getState().toast({ kind: 'success', text: tr('practice.recoveryDone') });
      }
      set((s) => ({ tick: s.tick + 1 }));
    }, 250);
  };

  async function putSession(s: PracticeSession) {
    await (await db()).put('sessions', s);
    set((st) => ({ sessions: st.sessions.some((x) => x.id === s.id) ? st.sessions.map((x) => (x.id === s.id ? s : x)) : [...st.sessions, s] }));
    localChanged();
  }

  return {
    loaded: false,
    sessions: [],
    logs: [],
    run: null,
    summary: null,
    tick: 0,

    async load() {
      const d = await db();
      const [sessions, logs, run] = await Promise.all([d.getAll('sessions'), d.getAll('logs'), kvGet<T.RunState | null>(RUN_KEY)]);
      // A run survives closing the app: its timers are timestamps, so they are still exact.
      const settled = run ? T.settle(run, Date.now()) : null;
      set({ sessions, logs, run: settled, loaded: true });
      if (settled) { persistRun(settled); startTicker(); }
    },
    async reload() {
      const d = await db();
      set({ sessions: await d.getAll('sessions'), logs: await d.getAll('logs') });
    },

    async createSession(title) {
      const t = Date.now();
      const s: PracticeSession = { id: uid(), title: title.trim() || tr('practice.untitled'), items: [], createdAt: t, updatedAt: t, rev: 0, dirty: true };
      await putSession(s);
      return s;
    },
    async saveSession(s) { await putSession({ ...s, updatedAt: Date.now(), dirty: true }); },
    async deleteSession(id) {
      const s = get().sessions.find((x) => x.id === id);
      if (s) await putSession({ ...s, deleted: true, updatedAt: Date.now(), dirty: true });
      if (get().run?.sessionId === id) get().discard();
    },
    async deleteLog(id) {
      const l = get().logs.find((x) => x.id === id);
      if (!l) return;
      const next = { ...l, deleted: true, updatedAt: Date.now(), dirty: true };
      await (await db()).put('logs', next);
      set((st) => ({ logs: st.logs.map((x) => (x.id === id ? next : x)) }));
      localChanged();
    },

    studyMs: () => { const r = get().run; return r ? T.studyMs(r, Date.now()) : 0; },
    recoveryMs: () => { const r = get().run; return r ? T.recoveryMs(r, Date.now()) : 0; },

    start(sessionId) {
      const run = T.startRun(sessionId, Date.now());
      set({ run, summary: null });
      persistRun(run);
      startTicker();
    },
    update(fn) {
      const run = get().run;
      if (!run) return;
      const next = T.settle(fn(run, Date.now()), Date.now());
      set({ run: next });
      persistRun(next);
    },

    async finish() {
      const run = get().run;
      if (!run) return null;
      const now = Date.now();
      const session = get().sessions.find((s) => s.id === run.sessionId);
      const items: PracticeItem[] = session?.items ?? [];
      const ex = items.filter((i) => i.kind === 'exercise');
      const rec = items.filter((i) => i.kind === 'recovery');
      const log: PracticeLog = {
        id: uid(), sessionId: run.sessionId, title: session?.title ?? '', startedAt: run.startedAt, endedAt: now,
        studyMs: T.studyMs(run, now), recoveryMs: T.recoveryMs(run, now),
        exercisesCompleted: ex.filter((i) => run.done.includes(i.id)).length, exercisesTotal: ex.length,
        recoveriesCompleted: rec.filter((i) => run.done.includes(i.id)).length, recoveriesTotal: rec.length,
        updatedAt: now, rev: 0, dirty: true,
      };
      await (await db()).put('logs', log);
      clearInterval(ticker);
      set((st) => ({ run: null, summary: log, logs: [...st.logs, log] }));
      persistRun(null);
      localChanged();
      return log;
    },
    discard() {
      clearInterval(ticker);
      set({ run: null });
      persistRun(null);
    },
    closeSummary: () => set({ summary: null }),
  };
});

// Back from the background: settle a recovery that ended while the iPad was asleep.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && usePractice.getState().run) usePractice.getState().update((s) => s);
  });
}
