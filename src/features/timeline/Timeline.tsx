/**
 * Multitrack timeline – shared by Audio Studio and Video Studio.
 *
 * Fully virtualised: only the visible part of each clip is laid out and drawn,
 * so hour-long recordings at sample-level zoom stay fluid on iPad.
 *
 * Gestures (Pointer Events, works with finger, Apple Pencil, mouse, trackpad):
 *  - tap clip: select (⇧/⌘ to add)          - drag clip: move (snaps to edges/playhead)
 *  - drag clip edges: trim                   - drag round handles: fade in/out
 *  - tap empty area: move playhead           - drag empty area: scroll
 *  - pinch: zoom around fingers              - ruler: scrub
 *  - trackpad/mouse wheel: scroll, ctrl/pinch: zoom
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AudioEngine } from '@/engine/audio/AudioEngine';
import { useRaf } from '@/engine/audio/usePlayback';
import { useMedia } from '@/engine/media/mediaLibrary';
import { formatTime } from '@/lib/format';
import { useApp } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import type { Clip, Timeline as TL, TimelineKey, Track } from '@/types/project';
import { cx } from '@/ui/controls';
import { IconCamera, IconFit, IconSpeaker, IconZoomIn, IconZoomOut } from '@/ui/Icons';
import { ClipView } from './ClipView';
import { clipEnd, expandLinked, findClip, MIN_CLIP, snap, snapPoints, timelineDuration, trimClip } from './timelineOps';
import { useView, zoomAround, zoomToFit } from './viewStore';

export const HEADER_W = 172;
const RULER_H = 30;
const CUT_LANE_H = 30;
const trackHeight = (t: Track) => (t.kind === 'video' ? 70 : 92);

type Drag =
  | { mode: 'pending-clip'; clipId: string; x0: number; y0: number; pointerId: number }
  | { mode: 'move'; clipIds: string[]; orig: Map<string, { start: number; trackIndex: number }>; anchorId: string; x0: number; y0: number; laneDelta: number }
  | { mode: 'trim'; clipId: string; edge: 'start' | 'end'; linked: string[] }
  | { mode: 'fade'; clipId: string; which: 'in' | 'out' }
  | { mode: 'cut'; cutId: string }
  | { mode: 'pan'; x0: number; y0: number; start0: number; scroll0: number; moved: boolean; additive: boolean }
  | { mode: 'pinch'; d0: number; pps0: number; anchor: number; cx: number }
  | { mode: 'scrub' };

interface Props { tlKey: TimelineKey; fps?: number }

export function Timeline({ tlKey, fps }: Props) {
  const tl = useProject((s) => s.project?.[tlKey]) as TL;
  const selection = useProject((s) => s.selection);
  const selectedTrackId = useProject((s) => s.selectedTrackId);
  const selectedCutId = useProject((s) => s.selectedCutId);
  const view = useView((s) => s.views[tlKey]);
  const snapLine = useView((s) => s.snapLine);
  const snapping = useApp((s) => s.settings.snapping);
  const assets = useMedia((s) => s.assets);

  const lanesRef = useRef<HTMLDivElement>(null);
  const [scrollY, setScrollY] = useState(0);
  const [height, setHeight] = useState(300);
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // ---- viewport size
  useLayoutEffect(() => {
    const el = lanesRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      useView.getState().setView(tlKey, { width: el.clientWidth });
      setHeight(el.clientHeight);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [tlKey]);

  const showCuts = tlKey === 'video' && tl.multicam;
  const lanesTop = showCuts ? CUT_LANE_H : 0;
  const tracksH = tl.tracks.reduce((a, t) => a + trackHeight(t), 0) + lanesTop;
  const maxScrollY = Math.max(0, tracksH + 60 - height);
  useEffect(() => { if (scrollY > maxScrollY) setScrollY(maxScrollY); }, [maxScrollY, scrollY]);

  const duration = timelineDuration(tl);
  const timeAtX = useCallback((x: number) => view.start + x / view.pps, [view.start, view.pps]);

  const laneAtY = (y: number): number => {
    let acc = lanesTop - scrollY;
    for (let i = 0; i < tl.tracks.length; i++) {
      const h = trackHeight(tl.tracks[i]);
      if (y >= acc && y < acc + h) return i;
      acc += h;
    }
    return y < lanesTop ? -1 : tl.tracks.length - 1;
  };

  const edit = useProject.getState().edit;
  const assetDuration = (c: Clip) => assets[c.assetId]?.duration ?? c.offset + c.duration;

  // ---- pointer handling -------------------------------------------------
  const local = (e: { clientX: number; clientY: number }) => {
    const r = lanesRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const el = lanesRef.current!;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic or already released pointer */ }
    const p = local(e);
    pointers.current.set(e.pointerId, p);

    if (pointers.current.size === 2) {
      // second finger → pinch zoom (cancels any clip drag before it modified anything meaningful)
      const [a, b] = [...pointers.current.values()];
      const cxp = (a.x + b.x) / 2;
      drag.current = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, pps0: view.pps, anchor: timeAtX(cxp), cx: cxp };
      useView.getState().setSnapLine(null);
      return;
    }
    if (pointers.current.size > 2) return;

    const target = e.target as HTMLElement;
    const handle = target.closest<HTMLElement>('[data-handle]')?.dataset.handle;
    const clipId = target.closest<HTMLElement>('[data-clip-id]')?.dataset.clipId;
    const cutId = target.closest<HTMLElement>('[data-cut-id]')?.dataset.cutId;
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    const st = useProject.getState();

    if (cutId) {
      st.selectCut(cutId);
      useProject.getState().checkpoint(tlKey);
      drag.current = { mode: 'cut', cutId };
      return;
    }
    if (clipId && handle) {
      useProject.getState().checkpoint(tlKey);
      if (handle === 'trim-start' || handle === 'trim-end') {
        const linked = [...expandLinked(tl, [clipId])];
        drag.current = { mode: 'trim', clipId, edge: handle === 'trim-start' ? 'start' : 'end', linked };
      } else drag.current = { mode: 'fade', clipId, which: handle === 'fade-in' ? 'in' : 'out' };
      return;
    }
    if (clipId) {
      if (!st.selection.has(clipId) || additive) st.select([clipId], additive);
      const f = findClip(tl, clipId);
      if (f) st.selectTrack(f.track.id);
      drag.current = { mode: 'pending-clip', clipId, x0: p.x, y0: p.y, pointerId: e.pointerId };
      return;
    }
    drag.current = { mode: 'pan', x0: p.x, y0: p.y, start0: view.start, scroll0: scrollY, moved: false, additive };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const d = drag.current;
    if (!d) return;
    const tol = 10 / view.pps;

    switch (d.mode) {
      case 'pinch': {
        const [a, b] = [...pointers.current.values()];
        if (!b) return;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const cxp = (a.x + b.x) / 2;
        const pps = Math.max(0.2, Math.min(48000, (d.pps0 * dist) / d.d0));
        useView.getState().setView(tlKey, { pps, start: d.anchor - cxp / pps });
        return;
      }
      case 'pan': {
        const dx = p.x - d.x0, dy = p.y - d.y0;
        if (!d.moved && Math.hypot(dx, dy) < 6) return;
        d.moved = true;
        useView.getState().setView(tlKey, { start: d.start0 - dx / view.pps });
        setScrollY(Math.max(0, Math.min(maxScrollY, d.scroll0 - dy)));
        return;
      }
      case 'pending-clip': {
        if (Math.hypot(p.x - d.x0, p.y - d.y0) < 6) return;
        // start moving the selection (+ linked clips)
        const ids = [...expandLinked(tl, useProject.getState().selection)];
        const orig = new Map<string, { start: number; trackIndex: number }>();
        tl.tracks.forEach((t, ti) => t.clips.forEach((c) => { if (ids.includes(c.id)) orig.set(c.id, { start: c.start, trackIndex: ti }); }));
        useProject.getState().checkpoint(tlKey);
        drag.current = { mode: 'move', clipIds: ids, orig, anchorId: d.clipId, x0: d.x0, y0: d.y0, laneDelta: 0 };
        return;
      }
      case 'move': {
        let dt = (p.x - d.x0) / view.pps;
        const minStart = Math.min(...[...d.orig.values()].map((o) => o.start));
        dt = Math.max(-minStart, dt);
        const anchor = d.orig.get(d.anchorId)!;
        const anchorClip = findClip(tl, d.anchorId)?.clip;
        let line: number | null = null;
        if (snapping && anchorClip) {
          const pts = snapPoints(tl, new Set(d.clipIds), AudioEngine.position);
          const s1 = snap(anchor.start + dt, pts, tol);
          const s2 = snap(anchor.start + dt + anchorClip.duration, pts, tol);
          if (s1.snapped && (!s2.snapped || Math.abs(s1.value - anchor.start - dt) <= Math.abs(s2.value - anchor.start - dt - anchorClip.duration))) { dt = s1.value - anchor.start; line = s1.value; }
          else if (s2.snapped) { dt = s2.value - anchor.start - anchorClip.duration; line = s2.value; }
        }
        useView.getState().setSnapLine(line);
        // vertical: move to another lane of the same kind (only if valid for every clip)
        const targetLane = laneAtY(p.y);
        let laneDelta = targetLane >= 0 ? targetLane - anchor.trackIndex : 0;
        const valid = [...d.orig.values()].every((o) => {
          const t = tl.tracks[o.trackIndex + laneDelta];
          return t && t.kind === tl.tracks[o.trackIndex].kind;
        });
        if (!valid) laneDelta = 0;
        d.laneDelta = laneDelta;
        edit(tlKey, (draft) => {
          const moving: { clip: Clip; ti: number }[] = [];
          draft.tracks.forEach((t) => { t.clips = t.clips.filter((c) => { if (d.orig.has(c.id)) { moving.push({ clip: c, ti: 0 }); return false; } return true; }); });
          for (const m of moving) {
            const o = d.orig.get(m.clip.id)!;
            m.clip.start = Math.max(0, o.start + dt);
            const t = draft.tracks[o.trackIndex + laneDelta];
            t.clips.push(m.clip);
            t.clips.sort((a, b) => a.start - b.start);
          }
        }, { history: false });
        return;
      }
      case 'trim': {
        let t = timeAtX(p.x);
        let line: number | null = null;
        if (snapping) { const s = snap(t, snapPoints(tl, new Set(d.linked), AudioEngine.position), tol); if (s.snapped) { t = s.value; line = t; } }
        useView.getState().setSnapLine(line);
        edit(tlKey, (draft) => {
          for (const id of d.linked) {
            const f = findClip(draft, id);
            if (f) trimClip(f.clip, d.edge, t, assetDuration(f.clip));
          }
        }, { history: false });
        return;
      }
      case 'fade': {
        const t = timeAtX(p.x);
        edit(tlKey, (draft) => {
          const f = findClip(draft, d.clipId);
          if (!f) return;
          const c = f.clip;
          if (d.which === 'in') c.fadeIn = Math.max(0, Math.min(c.duration - c.fadeOut, t - c.start));
          else c.fadeOut = Math.max(0, Math.min(c.duration - c.fadeIn, clipEnd(c) - t));
          if (c.fadeIn < MIN_CLIP) c.fadeIn = 0;
          if (c.fadeOut < MIN_CLIP) c.fadeOut = 0;
        }, { history: false });
        return;
      }
      case 'cut': {
        let t = Math.max(0, timeAtX(p.x));
        if (snapping) t = snap(t, snapPoints(tl, new Set(), AudioEngine.position), tol).value;
        edit(tlKey, (draft) => {
          const c = draft.cuts.find((x) => x.id === d.cutId);
          if (c) c.time = t;
          draft.cuts.sort((a, b) => a.time - b.time);
        }, { history: false });
        return;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    useView.getState().setSnapLine(null);
    if (d?.mode === 'pinch') { if (pointers.current.size === 0) drag.current = null; return; }
    if (d?.mode === 'pan' && !d.moved) {
      // tap on empty area: move playhead + deselect
      const p = local(e);
      if (!d.additive) useProject.getState().select([]);
      const lane = laneAtY(p.y);
      if (lane >= 0 && tl.tracks[lane]) useProject.getState().selectTrack(tl.tracks[lane].id);
      AudioEngine.seek(Math.max(0, timeAtX(p.x)));
    }
    if (d?.mode === 'pending-clip') {
      // plain tap on a clip also moves the playhead there (handy for split)
      const p = local(e);
      if (!e.shiftKey && !e.metaKey) AudioEngine.seek(Math.max(0, timeAtX(p.x)));
    }
    drag.current = null;
  };

  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      zoomAround(tlKey, Math.exp(-e.deltaY * 0.01), timeAtX(local(e).x));
      return;
    }
    const dx = e.shiftKey ? e.deltaY : e.deltaX;
    const dy = e.shiftKey ? 0 : e.deltaY;
    if (dx) useView.getState().setView(tlKey, { start: view.start + dx / view.pps });
    if (dy) setScrollY((s) => Math.max(0, Math.min(maxScrollY, s + dy)));
  };

  // prevent Safari page zoom on trackpad pinch inside the timeline
  useEffect(() => {
    const el = lanesRef.current;
    if (!el) return;
    const stop = (e: Event) => e.preventDefault();
    el.addEventListener('wheel', stop, { passive: false });
    el.addEventListener('gesturestart', stop);
    el.addEventListener('gesturechange', stop);
    return () => { el.removeEventListener('wheel', stop); el.removeEventListener('gesturestart', stop); el.removeEventListener('gesturechange', stop); };
  }, []);

  // ---- render -----------------------------------------------------------
  let y = lanesTop;
  const lanes = tl.tracks.map((t) => {
    const top = y; const h = trackHeight(t); y += h;
    return { t, top, h };
  });
  const soloActive = tl.tracks.some((t) => t.solo);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ruler row */}
      <div className="flex shrink-0">
        <div className="flex shrink-0 items-center justify-center gap-0.5 hairline-b" style={{ width: HEADER_W, height: RULER_H }}>
          <button className="press rounded-full p-1.5 text-fg2 hover:bg-fill" title="Riduci zoom (−)" onClick={() => zoomAround(tlKey, 1 / 1.6, AudioEngine.position)}><IconZoomOut size={18} /></button>
          <button className="press rounded-full p-1.5 text-fg2 hover:bg-fill" title="Adatta alla finestra" onClick={() => zoomToFit(tlKey, duration)}><IconFit size={18} /></button>
          <button className="press rounded-full p-1.5 text-fg2 hover:bg-fill" title="Aumenta zoom (+)" onClick={() => zoomAround(tlKey, 1.6, AudioEngine.position)}><IconZoomIn size={18} /></button>
        </div>
        <Ruler tlKey={tlKey} fps={fps} />
      </div>

      <div className="relative flex min-h-0 flex-1">
        {/* track headers */}
        <div className="relative shrink-0 overflow-hidden" style={{ width: HEADER_W }}>
          <div style={{ transform: `translateY(${-scrollY}px)` }}>
            {showCuts && <div className="flex items-center px-3 text-[11px] font-semibold tracking-wide text-fg2 uppercase" style={{ height: CUT_LANE_H }}>Regia multicam</div>}
            {lanes.map(({ t, h }) => <TrackHeader key={t.id} track={t} tlKey={tlKey} height={h} selected={selectedTrackId === t.id} />)}
          </div>
        </div>

        {/* lanes */}
        <div
          ref={lanesRef}
          className="relative min-w-0 flex-1 overflow-hidden"
          style={{ touchAction: 'none' }}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          <div className="absolute inset-x-0 top-0" style={{ transform: `translateY(${-scrollY}px)` }}>
            {showCuts && <CutLane tl={tl} viewStart={view.start} pps={view.pps} width={view.width} selectedCutId={selectedCutId} />}
            {lanes.map(({ t, top, h }, i) => (
              <div key={t.id} className={cx('absolute inset-x-0', i % 2 ? 'bg-[var(--lane-alt)]' : 'bg-[var(--lane)]', selectedTrackId === t.id && 'bg-[rgb(var(--accent-rgb)/.07)]')} style={{ top, height: h }}>
                {t.clips.map((c) => (
                  <ClipView key={c.id} clip={c} track={t} viewStart={view.start} pps={view.pps} viewWidth={view.width} height={h}
                    selected={selection.has(c.id)} dimmed={t.mute || (t.kind === 'audio' && soloActive && !t.solo)} />
                ))}
              </div>
            ))}
            {tl.tracks.length === 0 && (
              <div className="pointer-events-none flex h-40 items-center justify-center text-[15px] text-fg3">
                {tlKey === 'audio' ? 'Importa le tue registrazioni per iniziare' : 'Importa video e audio per iniziare'}
              </div>
            )}
          </div>
          {snapLine != null && <div className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-warning" style={{ left: (snapLine - view.start) * view.pps }} />}
          <Playhead tlKey={tlKey} />
        </div>
      </div>
    </div>
  );
}

function TrackHeader({ track, tlKey, height, selected }: { track: Track; tlKey: TimelineKey; height: number; selected: boolean }) {
  const edit = useProject((s) => s.edit);
  const set = (fn: (t: Track) => void) => edit(tlKey, (d) => { const t = d.tracks.find((x) => x.id === track.id); if (t) fn(t); });
  const rename = async () => {
    const name = await useApp.getState().prompt({ title: 'Rinomina traccia', value: track.name, confirmLabel: 'Rinomina' });
    if (name) set((t) => { t.name = name; });
  };
  return (
    <div
      onClick={() => useProject.getState().selectTrack(track.id)}
      onDoubleClick={rename}
      className={cx('relative flex flex-col justify-center gap-1.5 border-r border-sep pr-2 pl-3 hairline-b', selected && 'bg-[rgb(var(--accent-rgb)/.1)]')}
      style={{ height }}
    >
      <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full" style={{ background: track.color }} />
      <div className="flex items-center gap-1.5 text-[13px] font-semibold">
        <span className="text-fg3">{track.kind === 'video' ? <IconCamera size={15} /> : <IconSpeaker size={15} />}</span>
        <span className="truncate">{track.name}</span>
      </div>
      <div className="flex items-center gap-1.5">
        {track.kind === 'audio' ? (
          <>
            <button aria-label="Mute" title="Mute" onClick={(e) => { e.stopPropagation(); set((t) => { t.mute = !t.mute; }); }}
              className={cx('press h-8 w-9 rounded-[8px] text-[13px] font-bold', track.mute ? 'bg-warning text-white' : 'bg-fill text-fg2')}>M</button>
            <button aria-label="Solo" title="Solo" onClick={(e) => { e.stopPropagation(); set((t) => { t.solo = !t.solo; }); }}
              className={cx('press h-8 w-9 rounded-[8px] text-[13px] font-bold', track.solo ? 'bg-success text-white' : 'bg-fill text-fg2')}>S</button>
            <span className="ml-auto text-[11px] text-fg3 tabular">{track.volume === 0 ? '−∞' : (20 * Math.log10(track.volume)).toFixed(1)} dB</span>
          </>
        ) : (
          <button onClick={(e) => { e.stopPropagation(); set((t) => { t.mute = !t.mute; }); }}
            className={cx('press h-8 rounded-[8px] px-2.5 text-[12px] font-semibold', track.mute ? 'bg-warning text-white' : 'bg-fill text-fg2')}>
            {track.mute ? 'Nascosta' : 'Visibile'}
          </button>
        )}
      </div>
    </div>
  );
}

function CutLane({ tl, viewStart, pps, width, selectedCutId }: { tl: TL; viewStart: number; pps: number; width: number; selectedCutId: string | null }) {
  const cuts = [...tl.cuts].sort((a, b) => a.time - b.time);
  const end = Math.max(timelineDuration(tl), cuts.at(-1)?.time ?? 0);
  return (
    <div className="absolute inset-x-0 top-0 hairline-b" style={{ height: CUT_LANE_H }}>
      {cuts.map((c, i) => {
        const t1 = cuts[i + 1]?.time ?? end;
        const x0 = (c.time - viewStart) * pps, x1 = (t1 - viewStart) * pps;
        if (x1 < -20 || x0 > width + 20) return null;
        const track = tl.tracks.find((t) => t.id === c.trackId);
        return (
          <div key={c.id} data-cut-id={c.id}
            className={cx('absolute top-[4px] flex h-[22px] items-center overflow-hidden rounded-[6px] px-2 text-[11px] font-semibold text-white', selectedCutId === c.id && 'ring-2 ring-white')}
            style={{ left: Math.max(-20, x0), width: Math.max(4, Math.min(x1, width + 20) - Math.max(-20, x0)), background: track?.color ?? '#888' }}>
            <span className="truncate">{track?.name ?? 'Angolo rimosso'}</span>
          </div>
        );
      })}
    </div>
  );
}

function Ruler({ tlKey, fps }: { tlKey: TimelineKey; fps?: number }) {
  const view = useView((s) => s.views[tlKey]);
  const ref = useRef<HTMLCanvasElement>(null);
  const scrubbing = useRef(false);

  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = view.width, H = RULER_H;
    c.width = W * dpr; c.height = H * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement);
    g.fillStyle = css.getPropertyValue('--text-2');
    g.strokeStyle = css.getPropertyValue('--text-3');
    g.font = '500 10px -apple-system, system-ui, sans-serif';
    // choose a "nice" major step ≥ 80 px
    const steps = [0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
    const major = steps.find((s) => s * view.pps >= 80) ?? 3600;
    const div = major >= 60 ? 6 : 5;
    const minor = major / div;
    const t1 = view.start + W / view.pps;
    g.beginPath();
    // integer tick index → no floating-point drift on long timelines
    for (let i = Math.floor(view.start / minor); i * minor <= t1; i++) {
      const t = i * minor;
      const x = Math.round((t - view.start) * view.pps) + 0.5;
      const isMajor = i % div === 0;
      g.moveTo(x, isMajor ? 12 : 21); g.lineTo(x, H);
      if (isMajor) {
        let label = formatTime(t, major < 1);
        if (major < 0.001) label += String(Math.round(t * 10000) % 10); // 0.1 ms resolution
        g.fillText(label, x + 4, 10);
      }
    }
    g.lineWidth = 1;
    g.stroke();
  }, [view, fps]);

  const seekAt = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    AudioEngine.seek(Math.max(0, view.start + (e.clientX - r.left) / view.pps));
  };
  return (
    <div className="relative flex-1 hairline-b" style={{ height: RULER_H, touchAction: 'none' }}
      onPointerDown={(e) => { try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ } scrubbing.current = true; seekAt(e); }}
      onPointerMove={(e) => { if (scrubbing.current) seekAt(e); }}
      onPointerUp={() => { scrubbing.current = false; }}
      onPointerCancel={() => { scrubbing.current = false; }}>
      <canvas ref={ref} className="absolute inset-0" style={{ width: view.width, height: RULER_H }} />
    </div>
  );
}

/** Playhead: moved imperatively every frame; auto-scrolls the view while playing. */
function Playhead({ tlKey }: { tlKey: TimelineKey }) {
  const ref = useRef<HTMLDivElement>(null);
  useRaf((pos) => {
    const { views, setView } = useView.getState();
    const v = views[tlKey];
    let x = (pos - v.start) * v.pps;
    if (AudioEngine.playing && useApp.getState().settings.autoFollow && (x > v.width * 0.92 || x < 0)) {
      setView(tlKey, { start: pos - (v.width * 0.08) / v.pps });
      x = v.width * 0.08;
    }
    if (ref.current) {
      ref.current.style.transform = `translateX(${x}px)`;
      ref.current.style.opacity = x < -2 || x > v.width + 2 ? '0' : '1';
    }
  });
  return (
    <div ref={ref} className="pointer-events-none absolute top-0 bottom-0 left-0 z-30 w-0">
      <div className="absolute top-0 bottom-0 -left-px w-[2px] bg-accent shadow-[0_0_6px_rgb(var(--accent-rgb)/.6)]" />
      <div className="absolute -top-[1px] -left-[6px] h-3 w-3 rotate-45 rounded-[2px] bg-accent" />
    </div>
  );
}
