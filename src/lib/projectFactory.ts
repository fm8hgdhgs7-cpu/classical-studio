import { uid } from './id';
import type { Clip, EqSettings, Project, Timeline, Track, TrackKind } from '@/types/project';

export const TRACK_COLORS = ['#0a84ff', '#bf5af2', '#ff9f0a', '#30d158', '#ff375f', '#64d2ff', '#ffd60a', '#ac8e68'];

export const defaultEq = (): EqSettings => ({ enabled: false, lowCut: false, lowGain: 0, midGain: 0, midFreq: 1000, highGain: 0 });

export function createTrack(kind: TrackKind, name: string, index: number): Track {
  return {
    id: uid(), kind, name, volume: 1, pan: 0, mute: false, solo: false, eq: defaultEq(), clips: [],
    color: TRACK_COLORS[index % TRACK_COLORS.length],
  };
}

export const emptyTimeline = (): Timeline => ({ tracks: [], masterVolume: 1, cuts: [], multicam: false });

export function createProject(name: string): Project {
  const now = Date.now();
  return {
    id: uid(), name, createdAt: now, updatedAt: now, assetIds: [],
    audio: emptyTimeline(), video: emptyTimeline(),
    videoSettings: { width: 1920, height: 1080, fps: 30 },
  };
}

export function createClip(p: Omit<Clip, 'id' | 'gainDb' | 'fadeIn' | 'fadeOut'> & Partial<Clip>): Clip {
  return { id: uid(), gainDb: 0, fadeIn: 0, fadeOut: 0, ...p };
}

export function duplicateProject(p: Project): Project {
  const copy: Project = structuredClone(p);
  copy.id = uid();
  copy.name = `${p.name} copia`;
  copy.createdAt = copy.updatedAt = Date.now();
  return copy;
}

/** Ensures the project matches the current schema (forward-compatible loads). */
export function migrateProject(p: Project): Project {
  for (const tl of [p.audio, p.video]) {
    tl.cuts ??= [];
    tl.multicam ??= false;
    tl.masterVolume ??= 1;
    for (const t of tl.tracks) t.eq = { ...defaultEq(), ...t.eq };
  }
  p.videoSettings ??= { width: 1920, height: 1080, fps: 30 };
  return p;
}
