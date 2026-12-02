/** Editing commands shared by toolbars, inspector and keyboard shortcuts. */
import { useEffect } from 'react';
import { AudioEngine } from '@/engine/audio/AudioEngine';
import { MediaLibrary } from '@/engine/media/mediaLibrary';
import { toast } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import type { Clip, TimelineKey } from '@/types/project';
import {
  copyClips, deleteClips, expandLinked, findClip, pasteClips, splitAt, timelineDuration,
} from '@/features/timeline/timelineOps';
import { zoomAround, zoomToFit } from '@/features/timeline/viewStore';

const st = () => useProject.getState();
const tl = (k: TimelineKey) => st().project![k];

export const Commands = {
  split(k: TimelineKey) {
    const t = AudioEngine.position;
    const sel = st().selection;
    const ids = sel.size ? expandLinked(tl(k), sel) : undefined;
    if (!splitAt(structuredClone(tl(k)), t, ids).length) { toast({ kind: 'info', title: 'Nessuna clip sotto la testina' }); return; }
    st().edit(k, (d) => { splitAt(d, t, ids); });
  },
  delete(k: TimelineKey) {
    const s = st();
    if (s.selectedCutId) {
      s.edit(k, (d) => { d.cuts = d.cuts.filter((c) => c.id !== s.selectedCutId); });
      s.selectCut(null);
      return;
    }
    if (!s.selection.size) return;
    const ids = expandLinked(tl(k), s.selection);
    s.edit(k, (d) => deleteClips(d, ids));
    s.select([]);
  },
  copy(k: TimelineKey) {
    const s = st();
    if (!s.selection.size) return;
    s.setClipboard(copyClips(tl(k), expandLinked(tl(k), s.selection)));
    toast({ kind: 'info', title: 'Copiato' });
  },
  cut(k: TimelineKey) { Commands.copy(k); Commands.delete(k); },
  paste(k: TimelineKey) {
    const s = st();
    if (!s.clipboard.length) return;
    const ti = s.selectedTrackId ? tl(k).tracks.findIndex((t) => t.id === s.selectedTrackId) : undefined;
    let ids: string[] = [];
    s.edit(k, (d) => { ids = pasteClips(d, s.clipboard, AudioEngine.position, ti != null && ti >= 0 ? ti : undefined); });
    s.select(ids);
  },
  selectAll(k: TimelineKey) { st().select(tl(k).tracks.flatMap((t) => t.clips.map((c) => c.id))); },
  nudge(k: TimelineKey, dt: number) {
    const s = st();
    if (!s.selection.size) return;
    const ids = expandLinked(tl(k), s.selection);
    s.edit(k, (d) => { for (const t of d.tracks) for (const c of t.clips) if (ids.has(c.id)) c.start = Math.max(0, c.start + dt); });
  },
  async normalize(k: TimelineKey, targetDb = -1) {
    const s = st();
    const ids = [...s.selection];
    if (!ids.length) { toast({ kind: 'info', title: 'Seleziona una o più clip audio' }); return; }
    const gains = new Map<string, number>();
    for (const id of ids) {
      const f = findClip(tl(k), id);
      if (!f || f.track.kind !== 'audio') continue;
      const buf = await MediaLibrary.ensureDecoded(f.clip.assetId);
      if (!buf) continue;
      const peak = clipPeak(buf, f.clip);
      if (peak > 0) gains.set(id, targetDb - 20 * Math.log10(peak));
    }
    if (!gains.size) { toast({ kind: 'info', title: 'Nessuna clip audio da normalizzare' }); return; }
    s.edit(k, (d) => { for (const t of d.tracks) for (const c of t.clips) if (gains.has(c.id)) c.gainDb = Math.round(gains.get(c.id)! * 100) / 100; });
    toast({ kind: 'success', title: `Normalizzato a ${targetDb} dBFS` });
  },
};

/** Peak absolute sample value inside the clip's source range. */
export function clipPeak(buf: AudioBuffer, c: Clip): number {
  const a = Math.max(0, Math.floor(c.offset * buf.sampleRate));
  const b = Math.min(buf.length, Math.ceil((c.offset + c.duration) * buf.sampleRate));
  let peak = 0;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = a; i < b; i++) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > peak) peak = v; }
  }
  return peak;
}

/** Keyboard shortcuts (iPad Magic Keyboard / desktop). */
export function useShortcuts(k: TimelineKey, frame: number) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, [contenteditable]')) return;
      if (useProject.getState().project == null) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const run = (fn: () => void) => { e.preventDefault(); fn(); };
      if (key === ' ') return run(() => void AudioEngine.toggle());
      if (mod && key === 'z') return run(() => (e.shiftKey ? st().redo() : st().undo()));
      if (mod && key === 'y') return run(() => st().redo());
      if (mod && key === 'c') return run(() => Commands.copy(k));
      if (mod && key === 'x') return run(() => Commands.cut(k));
      if (mod && key === 'v') return run(() => Commands.paste(k));
      if (mod && key === 'a') return run(() => Commands.selectAll(k));
      if (mod && key === 'b') return run(() => Commands.split(k));
      if (mod && key === 's') return run(() => void st().saveNow());
      if (!mod && key === 's') return run(() => Commands.split(k));
      if (key === 'backspace' || key === 'delete') return run(() => Commands.delete(k));
      if (key === 'home' || key === 'enter') return run(() => AudioEngine.seek(0));
      if (key === 'end') return run(() => AudioEngine.seek(timelineDuration(tl(k))));
      if (key === '+' || key === '=') return run(() => zoomAround(k, 1.6, AudioEngine.position));
      if (key === '-') return run(() => zoomAround(k, 1 / 1.6, AudioEngine.position));
      if (key === 'z' && !mod) return run(() => zoomToFit(k, timelineDuration(tl(k))));
      if (key === 'escape') return run(() => st().select([]));
      if (key === 'arrowleft' || key === 'arrowright') {
        const dir = key === 'arrowleft' ? -1 : 1;
        if (st().selection.size && e.altKey) return run(() => Commands.nudge(k, dir * (e.shiftKey ? 0.1 : frame)));
        return run(() => AudioEngine.seek(Math.max(0, AudioEngine.position + dir * (e.shiftKey ? 1 : frame))));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [k, frame]);
}
