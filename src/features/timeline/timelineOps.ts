/**
 * Pure editing operations on a Timeline draft (mutated in place: callers pass a
 * cloned draft through the project store, which records undo history).
 */
import { uid } from '@/lib/id';
import type { Clip, Timeline, Track } from '@/types/project';

export const MIN_CLIP = 0.01; // seconds

export const clipEnd = (c: Clip) => c.start + c.duration;

export function findClip(tl: Timeline, clipId: string): { track: Track; clip: Clip; index: number } | null {
  for (const track of tl.tracks) {
    const index = track.clips.findIndex((c) => c.id === clipId);
    if (index >= 0) return { track, clip: track.clips[index], index };
  }
  return null;
}

/** All clip ids sharing a link with any of the given clips (including themselves). */
export function expandLinked(tl: Timeline, ids: Iterable<string>): Set<string> {
  const out = new Set(ids);
  const links = new Set<string>();
  for (const id of out) { const f = findClip(tl, id); if (f?.clip.linkId) links.add(f.clip.linkId); }
  if (links.size) for (const t of tl.tracks) for (const c of t.clips) if (c.linkId && links.has(c.linkId)) out.add(c.id);
  return out;
}

export function timelineDuration(tl: Timeline): number {
  let end = 0;
  for (const t of tl.tracks) for (const c of t.clips) end = Math.max(end, clipEnd(c));
  return end;
}

export function sortClips(track: Track) { track.clips.sort((a, b) => a.start - b.start); }

/** Splits the given clips (or every clip under the playhead if none given) at `time`. */
export function splitAt(tl: Timeline, time: number, clipIds?: Set<string>): string[] {
  const created: string[] = [];
  const linkMap = new Map<string, string>();
  for (const track of tl.tracks) {
    for (const clip of [...track.clips]) {
      if (clipIds && !clipIds.has(clip.id)) continue;
      if (time <= clip.start + MIN_CLIP || time >= clipEnd(clip) - MIN_CLIP) continue;
      const leftDur = time - clip.start;
      const right: Clip = {
        ...clip, id: uid(), start: time, offset: clip.offset + leftDur,
        duration: clip.duration - leftDur, fadeIn: 0, fadeOut: clip.fadeOut,
      };
      if (clip.linkId) {
        if (!linkMap.has(clip.linkId)) linkMap.set(clip.linkId, uid());
        right.linkId = linkMap.get(clip.linkId);
      }
      clip.duration = leftDur;
      clip.fadeOut = 0;
      clip.fadeIn = Math.min(clip.fadeIn, clip.duration);
      right.fadeOut = Math.min(right.fadeOut, right.duration);
      track.clips.push(right);
      created.push(right.id);
    }
    sortClips(track);
  }
  return created;
}

export function deleteClips(tl: Timeline, ids: Set<string>) {
  for (const t of tl.tracks) t.clips = t.clips.filter((c) => !ids.has(c.id));
}

/** Deletes [a,b] from the selected clips and closes the gap? No – classical editing keeps
 * positions (sync matters), so "trim to range" just keeps the content in place. */
export function trimClip(clip: Clip, edge: 'start' | 'end', time: number, sourceDuration: number) {
  if (edge === 'start') {
    const minStart = clip.start - clip.offset; // can't go before source start
    const t = Math.min(Math.max(time, minStart), clipEnd(clip) - MIN_CLIP);
    const delta = t - clip.start;
    clip.start = t; clip.offset += delta; clip.duration -= delta;
  } else {
    const maxEnd = clip.start + (sourceDuration - clip.offset);
    const t = Math.max(Math.min(time, maxEnd), clip.start + MIN_CLIP);
    clip.duration = t - clip.start;
  }
  clip.fadeIn = Math.min(clip.fadeIn, clip.duration);
  clip.fadeOut = Math.min(clip.fadeOut, clip.duration - clip.fadeIn);
}

export interface ClipboardItem { trackIndex: number; kind: Track['kind']; clip: Clip }

export function copyClips(tl: Timeline, ids: Set<string>): ClipboardItem[] {
  const items: ClipboardItem[] = [];
  tl.tracks.forEach((t, trackIndex) => t.clips.forEach((c) => { if (ids.has(c.id)) items.push({ trackIndex, kind: t.kind, clip: structuredClone(c) }); }));
  return items;
}

/** Pastes clipboard items so the earliest clip lands on `at`. Keeps relative track layout. */
export function pasteClips(tl: Timeline, items: ClipboardItem[], at: number, targetTrackIndex?: number): string[] {
  if (!items.length) return [];
  const minStart = Math.min(...items.map((i) => i.clip.start));
  const minTrack = Math.min(...items.map((i) => i.trackIndex));
  const linkMap = new Map<string, string>();
  const ids: string[] = [];
  for (const it of items) {
    let ti = targetTrackIndex != null ? targetTrackIndex + (it.trackIndex - minTrack) : it.trackIndex;
    let track = tl.tracks[ti];
    if (!track || track.kind !== it.kind) {
      track = tl.tracks.find((t) => t.kind === it.kind)!;
      ti = tl.tracks.indexOf(track);
    }
    if (!track) continue;
    const c: Clip = { ...structuredClone(it.clip), id: uid(), start: at + (it.clip.start - minStart) };
    if (c.linkId) { if (!linkMap.has(c.linkId)) linkMap.set(c.linkId, uid()); c.linkId = linkMap.get(c.linkId); }
    track.clips.push(c);
    sortClips(track);
    ids.push(c.id);
  }
  return ids;
}

/** Collects candidate snap points (clip edges + playhead + zero). */
export function snapPoints(tl: Timeline, exclude: Set<string>, playhead: number): number[] {
  const pts = [0, playhead];
  for (const t of tl.tracks) for (const c of t.clips) if (!exclude.has(c.id)) pts.push(c.start, clipEnd(c));
  for (const cut of tl.cuts) pts.push(cut.time);
  return pts;
}

/** Returns the snapped value of `t` if within `tolerance` seconds of any point. */
export function snap(t: number, points: number[], tolerance: number): { value: number; snapped: boolean } {
  let best = t, bestD = tolerance;
  for (const p of points) { const d = Math.abs(p - t); if (d < bestD) { bestD = d; best = p; } }
  return { value: best, snapped: best !== t };
}

/** Which video clip is on screen at time t (multicam cuts or top-most visible track). */
export function activeVideoAt(tl: Timeline, t: number): { track: Track; clip: Clip } | null {
  const videoTracks = tl.tracks.filter((tr) => tr.kind === 'video');
  const clipAt = (track: Track) => track.clips.find((c) => t >= c.start && t < clipEnd(c));
  if (tl.multicam && tl.cuts.length) {
    const cuts = [...tl.cuts].sort((a, b) => a.time - b.time);
    let cut = cuts[0];
    for (const c of cuts) if (c.time <= t + 1e-9) cut = c;
    const track = videoTracks.find((v) => v.id === cut.trackId);
    if (track && !track.mute) { const clip = clipAt(track); if (clip) return { track, clip }; }
    // fall back to any angle that has picture
  }
  for (const track of videoTracks) {
    if (track.mute) continue;
    const clip = clipAt(track);
    if (clip) return { track, clip };
  }
  return null;
}

/** Adds a multicam cut at `time`, merging redundant consecutive cuts. */
export function addCut(tl: Timeline, time: number, trackId: string) {
  const EPS = 1 / 120;
  tl.cuts = tl.cuts.filter((c) => Math.abs(c.time - time) > EPS);
  tl.cuts.push({ id: uid(), time: Math.max(0, time), trackId });
  tl.cuts.sort((a, b) => a.time - b.time);
  // remove cuts that repeat the previous angle
  tl.cuts = tl.cuts.filter((c, i, arr) => i === 0 || arr[i - 1].trackId !== c.trackId);
}
