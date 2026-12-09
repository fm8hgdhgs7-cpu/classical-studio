import { describe, expect, it } from 'vitest';
import * as T from '@/features/practice/timer';

const MIN = 60_000;

describe('practice timer', () => {
  it('spec example: 45 min study, 15 min recovery', () => {
    let now = 0;
    let s = T.startRun('s', now);
    now += 15 * MIN; // exercise 1
    s = T.startRecovery(s, 'r1', 10 * MIN, now);
    now += 10 * MIN; s = T.settle(s, now); // recovery ends, study resumes automatically
    now += 20 * MIN; // exercise 2
    s = T.startRecovery(s, 'r2', 5 * MIN, now);
    now += 5 * MIN; s = T.settle(s, now);
    now += 10 * MIN; // exercise 3
    expect(T.studyMs(s, now)).toBe(45 * MIN);
    expect(T.recoveryMs(s, now)).toBe(15 * MIN);
    expect(s.done).toEqual(['r1', 'r2']);
  });

  it('study timer stops during recovery', () => {
    let s = T.startRun('s', 0);
    s = T.startRecovery(s, 'r', 10 * MIN, 5 * MIN);
    expect(T.studyMs(s, 9 * MIN)).toBe(5 * MIN);
    expect(T.recoveryElapsed(s.recovery!, 9 * MIN)).toBe(4 * MIN);
  });

  it('resumes from the exact end of the countdown even if noticed late (iPad asleep)', () => {
    let s = T.startRun('s', 0);
    s = T.startRecovery(s, 'r', 10 * MIN, 5 * MIN);
    s = T.settle(s, 40 * MIN); // app reopened 25 minutes after the recovery ended
    expect(s.recovery).toBeNull();
    expect(T.recoveryMs(s, 40 * MIN)).toBe(10 * MIN);
    expect(T.studyMs(s, 40 * MIN)).toBe(5 * MIN + 25 * MIN);
  });

  it('pausing the recovery extends it', () => {
    let s = T.startRun('s', 0);
    s = T.startRecovery(s, 'r', 5 * MIN, 0);
    s = T.pauseRecovery(s, 2 * MIN);
    expect(T.settle(s, 30 * MIN).recovery).not.toBeNull(); // paused: never expires
    s = T.resumeRecovery(s, 10 * MIN);
    expect(T.recoveryRemaining(s.recovery!, 12 * MIN)).toBe(1 * MIN);
    s = T.settle(s, 13 * MIN);
    expect(s.recovery).toBeNull();
    expect(T.studyMs(s, 20 * MIN)).toBe(7 * MIN); // resumed at 13
  });

  it('skip resumes study immediately and counts the recovery already spent', () => {
    let s = T.startRun('s', 0);
    s = T.startRecovery(s, 'r', 15 * MIN, 10 * MIN);
    s = T.skipRecovery(s, 'r', 13 * MIN);
    expect(T.recoveryMs(s, 20 * MIN)).toBe(3 * MIN);
    expect(T.studyMs(s, 20 * MIN)).toBe(17 * MIN);
    expect(s.skipped).toContain('r');
    expect(s.done).not.toContain('r');
  });

  it('skip before START keeps the study timer running', () => {
    let s = T.startRun('s', 0);
    s = T.skipRecovery(s, 'r', 5 * MIN);
    expect(T.studyMs(s, 8 * MIN)).toBe(8 * MIN);
    expect(T.recoveryMs(s, 8 * MIN)).toBe(0);
  });

  it('manual pause and resume', () => {
    let s = T.startRun('s', 0);
    s = T.pauseStudy(s, 4 * MIN);
    s = T.resumeStudy(s, 9 * MIN);
    expect(T.studyMs(s, 10 * MIN)).toBe(5 * MIN);
  });

  it('a 0-minute recovery completes at once', () => {
    let s = T.startRun('s', 0);
    s = T.startRecovery(s, 'r', 0, 3 * MIN);
    expect(s.recovery).toBeNull();
    expect(s.done).toContain('r');
    expect(T.studyMs(s, 5 * MIN)).toBe(5 * MIN);
  });
});
