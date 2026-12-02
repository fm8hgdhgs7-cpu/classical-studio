/** Mini-map of the whole project: every clip's waveform, with the visible window. Tap/drag to navigate. */
import { useLayoutEffect, useRef } from 'react';
import { AudioEngine } from '@/engine/audio/AudioEngine';
import { useRaf } from '@/engine/audio/usePlayback';
import { useMedia } from '@/engine/media/mediaLibrary';
import { drawWaveform } from '@/engine/waveform/renderWaveform';
import { clipEnvelope } from '@/engine/audio/graph';
import { useProject } from '@/store/projectStore';
import type { TimelineKey } from '@/types/project';
import { timelineDuration } from '@/features/timeline/timelineOps';
import { useView } from '@/features/timeline/viewStore';

export function Overview({ tlKey }: { tlKey: TimelineKey }) {
  const tl = useProject((s) => s.project![tlKey]);
  const peaks = useMedia((s) => s.peaks);
  const view = useView((s) => s.views[tlKey]);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const duration = Math.max(1, timelineDuration(tl) * 1.02);
  const audioTracks = tl.tracks.filter((t) => t.kind === 'audio');

  useLayoutEffect(() => {
    const c = canvas.current, b = box.current;
    if (!c || !b) return;
    const W = b.clientWidth, H = b.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr; c.height = H * dpr;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    const n = Math.max(1, audioTracks.length);
    const laneH = H / n;
    const tmp = document.createElement('canvas');
    audioTracks.forEach((t, i) => {
      for (const clip of t.clips) {
        const x0 = (clip.start / duration) * W, w = (clip.duration / duration) * W;
        if (w < 1) continue;
        g.fillStyle = t.color + '33';
        g.fillRect(x0 * dpr, i * laneH * dpr + 1, w * dpr, laneH * dpr - 2);
        drawWaveform(tmp, { peaks: peaks[clip.assetId], srcFrom: clip.offset, srcTo: clip.offset + clip.duration, width: w, height: laneH - 2, color: t.color, envelope: (st) => clipEnvelope(clip, st - clip.offset) });
        if (tmp.width > 0 && tmp.height > 0) g.drawImage(tmp, x0 * dpr, (i * laneH + 1) * dpr);
      }
    });
  }, [tl, peaks, duration]); // eslint-disable-line react-hooks/exhaustive-deps

  useRaf((pos) => { if (head.current && box.current) head.current.style.transform = `translateX(${(pos / duration) * box.current.clientWidth}px)`; });

  const nav = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const t = ((e.clientX - r.left) / r.width) * duration;
    const span = view.width / view.pps;
    useView.getState().setView(tlKey, { start: Math.max(0, t - span / 2) });
    if (!AudioEngine.playing) AudioEngine.seek(Math.max(0, t));
  };
  const W = box.current?.clientWidth ?? 1;
  const vx = (view.start / duration) * W;
  const vw = Math.max(6, ((view.width / view.pps) / duration) * W);

  return (
    <div ref={box} className="relative h-full w-full overflow-hidden rounded-[14px] bg-fill" style={{ touchAction: 'none' }}
      onPointerDown={(e) => { try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ } nav(e); }}
      onPointerMove={(e) => { if (e.buttons || e.pointerType === 'touch') nav(e); }}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      {!audioTracks.length && <div className="absolute inset-0 flex items-center justify-center text-[13px] text-fg3">Panoramica del progetto</div>}
      <div className="pointer-events-none absolute top-0 bottom-0 rounded-[8px] border-2 border-accent bg-[rgb(var(--accent-rgb)/.08)]" style={{ left: vx, width: Math.min(vw, W - vx) }} />
      <div ref={head} className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-accent" />
    </div>
  );
}
