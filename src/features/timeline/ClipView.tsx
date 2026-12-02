import { memo, useLayoutEffect, useRef } from 'react';
import { clipEnvelope } from '@/engine/audio/graph';
import { MediaLibrary, useMedia } from '@/engine/media/mediaLibrary';
import { drawWaveform } from '@/engine/waveform/renderWaveform';
import type { Clip, Track } from '@/types/project';
import { cx } from '@/ui/controls';

const EDGE = 20; // px kept outside the viewport so edges never pop

interface Props { clip: Clip; track: Track; viewStart: number; pps: number; viewWidth: number; height: number; selected: boolean; dimmed: boolean }

export const ClipView = memo(function ClipView({ clip, track, viewStart, pps, viewWidth, height, selected, dimmed }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const peaks = useMedia((s) => s.peaks[clip.assetId]);
  const loadState = useMedia((s) => s.load[clip.assetId]);
  const progress = useMedia((s) => s.progress[clip.assetId]);
  const asset = useMedia((s) => s.assets[clip.assetId]);

  const x0 = (clip.start - viewStart) * pps;
  const x1 = x0 + clip.duration * pps;
  const vx0 = Math.max(x0, -EDGE);
  const vx1 = Math.min(x1, viewWidth + EDGE);
  const visible = vx1 > vx0;
  const w = vx1 - vx0;
  const isAudio = track.kind === 'audio';
  const waveH = height - 22;

  useLayoutEffect(() => {
    if (!visible || !isAudio || !canvas.current) return;
    const srcFrom = clip.offset + (vx0 - x0) / pps;
    const srcTo = clip.offset + (vx1 - x0) / pps;
    drawWaveform(canvas.current, {
      peaks, buffer: MediaLibrary.getBuffer(clip.assetId), srcFrom, srcTo, width: w, height: waveH,
      color: 'rgba(255,255,255,0.92)',
      envelope: (st) => clipEnvelope(clip, st - clip.offset),
    });
  }, [visible, isAudio, clip, vx0, vx1, x0, pps, w, waveH, peaks, loadState]);

  if (!visible) return null;
  const startVisible = x0 >= -EDGE;
  const endVisible = x1 <= viewWidth + EDGE;
  const fadeInPx = clip.fadeIn * pps, fadeOutPx = clip.fadeOut * pps;

  return (
    <div
      data-clip-id={clip.id}
      className={cx('absolute top-[3px] overflow-hidden rounded-[10px] transition-[box-shadow,opacity]', selected ? 'z-10 shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--accent),0_6px_18px_rgba(0,0,0,.25)]' : 'shadow-[0_1px_3px_rgba(0,0,0,.2)]', dimmed && 'opacity-45')}
      style={{ left: vx0, width: w, height: height - 6, background: `linear-gradient(180deg, ${track.color}f0, ${track.color}c8)` }}
    >
      {!isAudio && asset?.thumbnail && (
        <div className="pointer-events-none absolute inset-0 top-5 opacity-80" style={{ backgroundImage: `url(${asset.thumbnail})`, backgroundSize: 'auto 100%', backgroundRepeat: 'repeat-x', backgroundPositionX: x0 - vx0 }} />
      )}
      <div className="pointer-events-none relative flex h-5 items-center gap-1.5 overflow-hidden px-2 text-[11px] font-semibold text-white/95" style={{ paddingLeft: selected && startVisible && isAudio ? 8 + Math.max(14, fadeInPx) + 10 : 8 }}>
        {clip.linkId && <span className="opacity-80">⛓</span>}
        <span className="truncate">{clip.name}</span>
        {clip.gainDb !== 0 && <span className="rounded bg-black/20 px-1 tabular">{clip.gainDb > 0 ? '+' : ''}{clip.gainDb.toFixed(1)} dB</span>}
      </div>
      {isAudio && <canvas ref={canvas} className="pointer-events-none absolute left-0" style={{ top: 20, width: w, height: waveH }} />}
      {isAudio && loadState === 'loading' && !peaks && (
        <div className="pointer-events-none absolute inset-x-2 top-1/2 h-1 overflow-hidden rounded bg-white/25"><div className="h-full bg-white/80" style={{ width: `${(progress ?? 0) * 100}%` }} /></div>
      )}
      {loadState === 'error' && <div className="pointer-events-none absolute inset-0 top-5 flex items-center justify-center text-[11px] font-medium text-white">Audio non decodificabile</div>}

      {/* fade curves */}
      {isAudio && clip.fadeIn > 0 && startVisible && (
        <svg className="pointer-events-none absolute left-0" style={{ top: 20, left: x0 - vx0 }} width={fadeInPx} height={waveH} preserveAspectRatio="none" viewBox="0 0 100 100">
          <path d="M0 100 C 30 30, 60 0, 100 0 L 0 0 Z" fill="rgba(0,0,0,.28)" /><path d="M0 100 C 30 30, 60 0, 100 0" fill="none" stroke="#fff" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {isAudio && clip.fadeOut > 0 && endVisible && (
        <svg className="pointer-events-none absolute" style={{ top: 20, left: x1 - vx0 - fadeOutPx }} width={fadeOutPx} height={waveH} preserveAspectRatio="none" viewBox="0 0 100 100">
          <path d="M0 0 C 40 0, 70 30, 100 100 L 100 0 Z" fill="rgba(0,0,0,.28)" /><path d="M0 0 C 40 0, 70 30, 100 100" fill="none" stroke="#fff" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
      )}

      {selected && startVisible && (
        <>
          <div data-handle="trim-start" className="absolute top-0 bottom-0 left-0 z-20 flex w-5 cursor-ew-resize items-center justify-start" style={{ left: x0 - vx0 }}>
            <span className="ml-[3px] h-8 w-[5px] rounded-full bg-white shadow" />
          </div>
          {isAudio && <div data-handle="fade-in" className="absolute top-0 z-20 h-6 w-6 -translate-x-1/2 cursor-pointer" style={{ left: x0 - vx0 + Math.max(14, fadeInPx) }}><span className="m-auto mt-[5px] block h-3.5 w-3.5 rounded-full border-2 border-white bg-black/30" /></div>}
        </>
      )}
      {selected && endVisible && (
        <>
          <div data-handle="trim-end" className="absolute top-0 bottom-0 z-20 flex w-5 cursor-ew-resize items-center justify-end" style={{ left: x1 - vx0 - 20 }}>
            <span className="mr-[3px] h-8 w-[5px] rounded-full bg-white shadow" />
          </div>
          {isAudio && <div data-handle="fade-out" className="absolute top-0 z-20 h-6 w-6 -translate-x-1/2 cursor-pointer" style={{ left: x1 - vx0 - Math.max(14, fadeOutPx) }}><span className="m-auto mt-[5px] block h-3.5 w-3.5 rounded-full border-2 border-white bg-black/30" /></div>}
        </>
      )}
    </div>
  );
});
