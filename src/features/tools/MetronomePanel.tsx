import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/ui/Icons';
import { Slider, StepButton, cx } from '@/ui/controls';
import { useT } from '@/i18n';
import { audioContext } from '@/lib/audio';
import { useMetronome, scheduled } from './metronome';
import { BPM_MAX, BPM_MIN, TIME_SIGS, accentPattern, pulseSymbol, tapTempo } from './meter';

const MARKINGS: [number, string][] = [
  [40, 'Grave'], [55, 'Largo'], [66, 'Lento'], [76, 'Adagio'], [108, 'Andante'], [120, 'Moderato'],
  [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto'], [Infinity, 'Prestissimo'],
];
const marking = (bpm: number) => MARKINGS.find(([max]) => bpm < max)![1];

/** Beat lights driven by the audio clock (not by timers), so they match what is heard. */
function BeatLights() {
  const { running, sig } = useMetronome();
  const pattern = accentPattern(sig);
  const [cur, setCur] = useState(-1);
  useEffect(() => {
    if (!running) { setCur(-1); return; }
    let raf = 0;
    const ctx = audioContext();
    const tick = () => {
      const lat = (ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
      const now = ctx.currentTime - lat;
      let idx = -1;
      for (const b of scheduled) if (b.time <= now) idx = b.index;
      setCur(idx);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);
  return (
    <div className="flex h-6 items-center justify-center gap-2" aria-hidden>
      {pattern.map((lvl, i) => (
        <span key={`${sig}-${i}-${i === cur ? 'on' : 'off'}`}
          className={cx('block rounded-full transition-colors duration-75', i === cur ? (lvl === 2 ? 'bg-accent' : 'bg-sky') : 'bg-fill2', i === cur && 'animate-[beat_.18s_ease-out]')}
          style={{ width: lvl === 2 ? 16 : lvl === 1 ? 13 : 11, height: lvl === 2 ? 16 : lvl === 1 ? 13 : 11 }} />
      ))}
    </div>
  );
}

export function MetronomePanel() {
  const t = useT();
  const m = useMetronome();
  const taps = useRef<number[]>([]);
  const onTap = () => {
    const now = performance.now();
    if (taps.current.length && now - taps.current[taps.current.length - 1] > 2000) taps.current = [];
    taps.current.push(now);
    const bpm = tapTempo(taps.current);
    if (bpm) m.setBpm(bpm);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="text-center">
        <div className="flex items-baseline justify-center gap-2">
          <span className="text-[22px] text-fg2">{pulseSymbol(m.sig)} =</span>
          <span className="tabular text-[68px] leading-none font-semibold tracking-tight" aria-live="polite">{m.bpm}</span>
        </div>
        <div className="mt-1 text-[13px] font-medium tracking-wide text-fg2">{marking(m.bpm)} · BPM</div>
      </div>

      <div className="flex items-center gap-3">
        <StepButton dir={-1} label={t('metro.slower')} onStep={(d) => m.setBpm(m.bpm + d)} size={46} />
        <Slider label={t('metro.tempo')} value={m.bpm} min={BPM_MIN} max={BPM_MAX} onChange={m.setBpm} />
        <StepButton dir={1} label={t('metro.faster')} onStep={(d) => m.setBpm(m.bpm + d)} size={46} />
      </div>

      <BeatLights />

      <div className="flex items-center gap-3">
        <button type="button" onClick={m.toggle}
          className={cx('press flex h-14 flex-1 items-center justify-center gap-2 rounded-full text-[17px] font-semibold', m.running ? 'bg-fg text-bg' : 'bg-accent text-white shadow-[0_6px_18px_rgb(var(--accent-rgb)/.3)]')}>
          <Icon name={m.running ? 'stop' : 'play'} size={20} fill />
          {m.running ? t('metro.stop') : t('metro.start')}
        </button>
        <button type="button" onClick={onTap} className="press h-14 rounded-full bg-fill px-5 text-[15px] font-semibold">{t('metro.tap')}</button>
      </div>

      <div>
        <div className="mb-1.5 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('metro.timeSig')}</div>
        <div className="grid grid-cols-5 gap-1.5">
          {TIME_SIGS.map((s) => (
            <button key={s} type="button" onClick={() => m.setSig(s)}
              className={cx('press h-10 rounded-[10px] text-[15px] font-semibold tabular', m.sig === s ? 'bg-accent text-white' : 'bg-fill text-fg')}>{s}</button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Icon name="metronome" size={18} className="text-fg2" />
        <Slider label={t('metro.volume')} value={Math.round(m.volume * 100)} min={0} max={100} onChange={(v) => m.setVolume(v / 100)} />
        <span className="tabular w-10 text-right text-[13px] text-fg2">{Math.round(m.volume * 100)}%</span>
      </div>
    </div>
  );
}
