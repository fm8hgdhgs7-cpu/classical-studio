import { describe, expect, it } from 'vitest';
import { mergeInk, pickWinner } from '@/sync/merge';
import type { Stroke } from '@/lib/types';

const s = (id: string): Stroke => ({ id, tool: 'pen', color: 'red', size: 1, pts: [0, 0, 0.5, 10, 10, 0.5], pressure: true });

describe('annotation merge', () => {
  it('keeps strokes written on both devices', () => {
    const m = mergeInk({ strokes: [s('a'), s('b')], removed: [] }, { strokes: [s('a'), s('c')], removed: [] });
    expect(m.strokes.map((x) => x.id).sort()).toEqual(['a', 'b', 'c']);
  });
  it('respects an erase on either side', () => {
    const m = mergeInk({ strokes: [s('a')], removed: ['b'] }, { strokes: [s('a'), s('b')], removed: [] });
    expect(m.strokes.map((x) => x.id)).toEqual(['a']);
    expect(m.removed).toContain('b');
  });
  it('partial erase pieces from both sides survive', () => {
    const m = mergeInk({ strokes: [s('p1'), s('p2')], removed: ['orig'] }, { strokes: [s('orig'), s('x')], removed: [] });
    expect(m.strokes.map((x) => x.id).sort()).toEqual(['p1', 'p2', 'x']);
  });
});

describe('record conflicts', () => {
  it('newest edit wins', () => {
    expect(pickWinner({ updatedAt: 5 }, { updatedAt: 9 })).toBe('remote');
    expect(pickWinner({ updatedAt: 9 }, { updatedAt: 5 })).toBe('local');
  });
});
