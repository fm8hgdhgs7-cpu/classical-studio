/**
 * Video preview, slaved to the audio clock.
 *
 * One <video> element per camera angle (video track). Every animation frame the
 * expected source time is computed from AudioEngine.visualPosition(); small drift
 * is corrected by nudging playbackRate (no visible jumps), large drift by seeking.
 * The <video> elements are muted: all sound comes from the audio engine, so audio
 * and picture share one clock.
 */
import { useEffect, useRef, useState } from 'react';
import { AudioEngine } from '@/engine/audio/AudioEngine';
import { useRaf } from '@/engine/audio/usePlayback';
import { MediaLibrary } from '@/engine/media/mediaLibrary';
import { useProject } from '@/store/projectStore';
import type { Clip, Timeline, Track } from '@/types/project';
import { activeVideoAt, addCut, clipEnd } from '@/features/timeline/timelineOps';
import { cx } from '@/ui/controls';

const clipAt = (track: Track, t: number): Clip | undefined => track.clips.find((c) => t >= c.start && t < clipEnd(c));

export function VideoPreview({ tl, fps, aspect }: { tl: Timeline; fps: number; aspect: number }) {
  const angles = tl.tracks.filter((t) => t.kind === 'video');
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const thumbs = useRef(new Map<string, HTMLCanvasElement>());
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [programId, setProgramId] = useState<string | null>(null);
  const lastThumb = useRef(0);

  // object URLs for every asset used by a camera angle
  const assetIds = [...new Set(angles.flatMap((a) => a.clips.map((c) => c.assetId)))];
  const assetKey = assetIds.join(',');
  useEffect(() => {
    let alive = true;
    (async () => {
      const entries = await Promise.all(assetIds.map(async (id) => [id, await MediaLibrary.objectUrl(id)] as const));
      if (alive) setUrls(Object.fromEntries(entries.filter(([, u]) => u)) as Record<string, string>);
    })();
    return () => { alive = false; };
  }, [assetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useRaf((t) => {
    const playing = AudioEngine.playing;
    const act = activeVideoAt(tl, t);
    const actId = act?.track.id ?? null;
    if (actId !== programId) setProgramId(actId);
    const needAll = tl.multicam; // keep every angle running for instant switching
    const now = performance.now();
    const drawThumbs = needAll && now - lastThumb.current > 90;
    if (drawThumbs) lastThumb.current = now;

    for (const track of angles) {
      const el = videos.current.get(track.id);
      if (!el) continue;
      const clip = clipAt(track, t);
      const wanted = clip && (needAll || track.id === actId);
      if (!clip || !wanted) { if (!el.paused) el.pause(); continue; }
      const url = urls[clip.assetId];
      if (url && el.dataset.asset !== clip.assetId) { el.src = url; el.dataset.asset = clip.assetId; }
      if (el.readyState < 1) continue;
      const s = clip.offset + (t - clip.start);
      if (playing) {
        const drift = el.currentTime - s;
        if (el.paused) { el.currentTime = s; void el.play().catch(() => {}); }
        else if (Math.abs(drift) > 0.25) { el.currentTime = s; el.playbackRate = 1; }
        else if (Math.abs(drift) > 1 / (fps * 2)) el.playbackRate = Math.max(0.92, Math.min(1.08, 1 - drift * 0.8));
        else if (el.playbackRate !== 1) el.playbackRate = 1;
      } else {
        if (!el.paused) el.pause();
        if (!el.seeking && Math.abs(el.currentTime - s) > 1 / (fps * 2)) el.currentTime = s;
      }
      if (drawThumbs && el.readyState >= 2) {
        const c = thumbs.current.get(track.id);
        if (c) { try { c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height); } catch { /* frame not ready */ } }
      }
    }
  });

  const switchTo = (trackId: string) => {
    useProject.getState().edit('video', (d) => {
      if (!d.multicam) d.multicam = true;
      addCut(d, AudioEngine.position, trackId);
    });
    setActiveId(trackId);
    setTimeout(() => setActiveId(null), 250);
  };

  // number keys 1–9 cut to an angle (live switching while playing)
  useEffect(() => {
    if (!tl.multicam) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea') || e.metaKey || e.ctrlKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= angles.length) { e.preventDefault(); switchTo(angles[n - 1].id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // re-bind each render (angles change)

  return (
    <div className={cx('flex h-full min-h-0 w-full gap-2', tl.multicam && angles.length > 1 ? 'flex-row' : 'flex-col')}>
      <div className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-[18px] bg-black">
        <div className="relative max-h-full max-w-full" style={{ aspectRatio: String(aspect), height: '100%' }}>
          {angles.map((track) => (
            <video key={track.id} ref={(el) => { if (el) videos.current.set(track.id, el); else videos.current.delete(track.id); }}
              muted playsInline preload="auto" disablePictureInPicture
              className={cx('absolute inset-0 h-full w-full object-contain', track.id === programId ? 'opacity-100' : 'opacity-0')} />
          ))}
        </div>
        {!angles.length && <div className="absolute text-[15px] text-white/50">Anteprima video</div>}
        {angles.length > 0 && !programId && <div className="absolute text-[13px] text-white/40">Nessuna immagine in questo punto</div>}
        {tl.multicam && programId && (
          <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-danger px-2.5 py-1 text-[11px] font-bold text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />PROGRAM · {angles.find((a) => a.id === programId)?.name}
          </div>
        )}
      </div>
      {tl.multicam && angles.length > 1 && (
        <div className="scroll-y flex w-[min(34%,260px)] shrink-0 flex-col gap-2">
          {angles.map((a, i) => (
            <button key={a.id} onClick={() => switchTo(a.id)}
              className={cx('press relative shrink-0 overflow-hidden rounded-[12px] bg-black ring-[3px] transition-shadow', a.id === programId ? 'ring-danger' : 'ring-transparent', activeId === a.id && 'scale-[.97]')}
              style={{ aspectRatio: String(aspect) }}>
              <canvas ref={(c) => { if (c) thumbs.current.set(a.id, c); else thumbs.current.delete(a.id); }} width={320} height={Math.round(320 / aspect)} className="h-full w-full object-contain" />
              <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
                <span className="rounded bg-white/25 px-1">{i + 1}</span>{a.name}
              </span>
            </button>
          ))}
          <p className="px-1 text-[11px] text-fg3">Tocca un’inquadratura (o premi 1–{angles.length}) durante la riproduzione per tagliare in diretta.</p>
        </div>
      )}
    </div>
  );
}
