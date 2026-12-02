import { useRef } from 'react';
import { AudioEngine } from '@/engine/audio/AudioEngine';
import { usePlaying, usePosition, useRaf } from '@/engine/audio/usePlayback';
import { formatTime, formatTimecode } from '@/lib/format';
import { IconPause, IconPlay, IconStart, IconStop } from '@/ui/Icons';

export function Transport({ fps, duration }: { fps?: number; duration: number }) {
  const playing = usePlaying();
  const pos = usePosition();
  return (
    <div className="flex items-center gap-3">
      <div className="glass flex items-center gap-1 rounded-full p-1">
        <button aria-label="Inizio" title="Vai all’inizio (Home)" onClick={() => AudioEngine.seek(0)} className="press flex h-11 w-11 items-center justify-center rounded-full text-fg hover:bg-fill"><IconStart size={20} /></button>
        <button aria-label="Stop" title="Stop" onClick={() => AudioEngine.stop()} className="press flex h-11 w-11 items-center justify-center rounded-full text-fg hover:bg-fill"><IconStop size={18} /></button>
        <button aria-label={playing ? 'Pausa' : 'Play'} title="Play/Pausa (Spazio)" onClick={() => void AudioEngine.toggle()}
          className="press flex h-12 w-12 items-center justify-center rounded-full bg-accent text-white shadow-[0_4px_16px_rgb(var(--accent-rgb)/.45)]">
          {playing ? <IconPause size={22} /> : <IconPlay size={22} className="ml-0.5" />}
        </button>
      </div>
      <div className="glass flex h-14 flex-col justify-center rounded-[18px] px-4">
        <div className="tabular font-mono text-[22px] leading-none font-semibold tracking-tight">{fps ? formatTimecode(pos, fps) : formatTime(pos)}</div>
        <div className="tabular mt-1 font-mono text-[11px] text-fg3">{fps ? formatTime(pos) : ''} {fps ? '· ' : ''}durata {formatTime(duration, false)}</div>
      </div>
      <Meters />
    </div>
  );
}

/** Stereo peak meters with peak-hold (dBFS scale, −60…0). */
function Meters() {
  const bars = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const holds = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const clip = useRef<HTMLDivElement>(null);
  const state = useRef({ level: [0, 0], hold: [0, 0], holdT: [0, 0], clipT: 0 });
  useRaf(() => {
    const lv = AudioEngine.levels();
    const now = performance.now();
    const s = state.current;
    for (let i = 0; i < 2; i++) {
      const db = lv[i] > 0 ? 20 * Math.log10(lv[i]) : -90;
      const pct = Math.max(0, Math.min(1, (db + 60) / 60));
      s.level[i] = Math.max(pct, s.level[i] - 0.02); // smooth fall
      if (pct >= s.hold[i] || now - s.holdT[i] > 1500) { s.hold[i] = pct; s.holdT[i] = now; }
      if (lv[i] >= 0.999) s.clipT = now;
      if (bars[i].current) bars[i].current!.style.transform = `scaleX(${s.level[i]})`;
      if (holds[i].current) holds[i].current!.style.left = `${s.hold[i] * 100}%`;
    }
    if (clip.current) clip.current.style.opacity = now - s.clipT < 2000 ? '1' : '0.15';
  });
  return (
    <div className="glass hidden h-14 w-44 flex-col justify-center gap-1.5 rounded-[18px] px-3 lg:flex" title="Livelli master (dBFS)">
      {[0, 1].map((i) => (
        <div key={i} className="relative h-2 overflow-hidden rounded-full bg-fill">
          <div ref={bars[i]} className="absolute inset-0 origin-left rounded-full" style={{ background: 'linear-gradient(90deg,#30d158 0%,#30d158 70%,#ffd60a 85%,#ff453a 100%)', transform: 'scaleX(0)' }} />
          <div ref={holds[i]} className="absolute top-0 bottom-0 w-[2px] bg-fg/70" style={{ left: 0 }} />
        </div>
      ))}
      <div className="flex justify-between font-mono text-[9px] text-fg3"><span>−60</span><span>−24</span><span>−12</span><span>−6</span><span ref={clip} className="font-bold text-danger" style={{ opacity: 0.15 }}>0 CLIP</span></div>
    </div>
  );
}
