/**
 * Practice timing as pure functions of timestamps (never of an incrementing counter):
 * the figures stay exact if the iPad sleeps, Safari suspends the tab or the app is reopened.
 * The study timer excludes every recovery interval.
 */

export interface RecoveryRun {
  itemId: string;
  durationMs: number;
  /** Elapsed time accumulated before the last pause. */
  accMs: number;
  /** Running since (null = paused). */
  since: number | null;
}

export interface RunState {
  sessionId: string;
  startedAt: number;
  current: number;
  studyAccMs: number;
  studySince: number | null;
  recovery: RecoveryRun | null;
  recoveryTotalMs: number;
  done: string[];
  skipped: string[];
}

export function startRun(sessionId: string, now: number): RunState {
  return { sessionId, startedAt: now, current: 0, studyAccMs: 0, studySince: now, recovery: null, recoveryTotalMs: 0, done: [], skipped: [] };
}

export const studyMs = (s: RunState, now: number) => s.studyAccMs + (s.studySince != null ? Math.max(0, now - s.studySince) : 0);
export const recoveryElapsed = (r: RecoveryRun, now: number) => r.accMs + (r.since != null ? Math.max(0, now - r.since) : 0);
export const recoveryRemaining = (r: RecoveryRun, now: number) => Math.max(0, r.durationMs - recoveryElapsed(r, now));
/** Recovery time including a recovery in progress. */
export const recoveryMs = (s: RunState, now: number) => s.recoveryTotalMs + (s.recovery ? Math.min(s.recovery.durationMs, recoveryElapsed(s.recovery, now)) : 0);

const stopStudy = (s: RunState, at: number): RunState => (s.studySince == null ? s : { ...s, studyAccMs: s.studyAccMs + Math.max(0, at - s.studySince), studySince: null });
const resumeStudyAt = (s: RunState, at: number): RunState => (s.studySince != null ? s : { ...s, studySince: at });

export const pauseStudy = (s: RunState, now: number) => stopStudy(s, now);
export const resumeStudy = (s: RunState, now: number) => (s.recovery?.since != null ? s : resumeStudyAt(s, now));

/** START on the recovery screen: the study timer pauses and the countdown begins. */
export function startRecovery(s: RunState, itemId: string, durationMs: number, now: number): RunState {
  const paused = stopStudy(s, now);
  return settle({ ...paused, recovery: { itemId, durationMs, accMs: 0, since: now } }, now);
}

export function pauseRecovery(s: RunState, now: number): RunState {
  const r = s.recovery;
  if (!r || r.since == null) return s;
  return { ...s, recovery: { ...r, accMs: r.accMs + (now - r.since), since: null } };
}

export function resumeRecovery(s: RunState, now: number): RunState {
  const r = s.recovery;
  if (!r || r.since != null) return s;
  return { ...s, recovery: { ...r, since: now } };
}

/**
 * Finishes a recovery whose countdown has run out. The study timer resumes from the exact
 * moment the countdown ended (not from when the app noticed), so a sleeping iPad loses nothing.
 */
export function settle(s: RunState, now: number): RunState {
  const r = s.recovery;
  if (!r || r.since == null) return s;
  if (recoveryElapsed(r, now) < r.durationMs) return s;
  const endedAt = r.since + (r.durationMs - r.accMs);
  return resumeStudyAt({ ...s, recovery: null, recoveryTotalMs: s.recoveryTotalMs + r.durationMs, done: [...new Set([...s.done, r.itemId])] }, endedAt);
}

/** SKIP: any recovery time already spent is counted, and the study timer resumes immediately. */
export function skipRecovery(s: RunState, itemId: string, now: number): RunState {
  const r = s.recovery?.itemId === itemId ? s.recovery : null;
  const spent = r ? Math.min(r.durationMs, recoveryElapsed(r, now)) : 0;
  return resumeStudyAt({ ...s, recovery: r ? null : s.recovery, recoveryTotalMs: s.recoveryTotalMs + spent, skipped: [...new Set([...s.skipped, itemId])] }, now);
}

export const completeItem = (s: RunState, itemId: string): RunState => ({ ...s, done: [...new Set([...s.done, itemId])] });
export const uncompleteItem = (s: RunState, itemId: string): RunState => ({ ...s, done: s.done.filter((x) => x !== itemId) });
