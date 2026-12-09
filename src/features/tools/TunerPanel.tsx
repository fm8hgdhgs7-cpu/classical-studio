import { useEffect } from 'react';
import { Icon } from '@/ui/Icons';
import { Button, Slider, StepButton, cx } from '@/ui/controls';
import { useT } from '@/i18n';
import { useSettings } from '@/store/settings';
import { useTuner } from './tuner';
import { IN_TUNE_CENTS, toNote } from './pitch';

export const REF_MIN = 430;
export const REF_MAX = 450;

/** Horizontal tuning scale, −50 … +50 cents, with a moving indicator. */
function Scale({ cents, active }: { cents: number | null; active: boolean }) {
  const inTune = cents != null && Math.abs(cents) <= IN_TUNE_CENTS;
  const c = cents == null ? 0 : Math.max(-50, Math.min(50, cents));
  const pos = 50 + c; // percent
  const ticks = Array.from({ length: 21 }, (_, i) => -50 + i * 5);
  return (
    <div className="relative h-[86px] select-none" role="img" aria-label={cents == null ? '' : `${Math.round(cents)} cents`}>
      {/* graduated marks */}
      <div className="absolute inset-x-3 top-3 bottom-7">
        {ticks.map((v) => (
          <span key={v} className={cx('absolute top-1/2 w-px -translate-x-1/2 -translate-y-1/2', v === 0 ? 'h-full bg-transparent' : v % 10 === 0 ? 'h-[60%] bg-fg3' : 'h-[34%] bg-fill2')} style={{ left: `${50 + v}%` }} />
        ))}
        {/* central reference: lights green when in tune */}
        <span className={cx('absolute top-0 left-1/2 h-full w-[4px] -translate-x-1/2 rounded-full transition-colors duration-150', inTune ? 'bg-success shadow-[0_0_14px_var(--success)]' : 'bg-fg/25')} />
        {/* indicator */}
        {active && cents != null && (
          <span className={cx('absolute top-[-4px] bottom-[-4px] w-[6px] -translate-x-1/2 rounded-full transition-[left,background-color] duration-100 ease-out', inTune ? 'bg-success' : 'bg-danger')}
            style={{ left: `${pos}%` }} />
        )}
      </div>
      <div className="absolute inset-x-3 bottom-0 flex justify-between text-[11px] text-fg3 tabular">
        <span>−50</span><span>−25</span><span>0</span><span>+25</span><span>+50</span>
      </div>
    </div>
  );
}

export function TunerPanel() {
  const t = useT();
  const { status, reading, level, start, stop } = useTuner();
  const ref = useSettings((s) => s.tunerRef);
  const lang = useSettings((s) => s.lang);
  const setRef = (v: number) => useSettings.getState().set({ tunerRef: Math.round(Math.min(REF_MAX, Math.max(REF_MIN, v)) * 10) / 10 });

  // Listen while the panel is open; release the microphone when it closes.
  useEffect(() => { void useTuner.getState().start(); return () => useTuner.getState().stop(); }, []);

  const note = reading ? toNote(reading.freq, ref, lang) : null;
  const cents = reading ? reading.cents : null;
  const inTune = cents != null && Math.abs(cents) <= IN_TUNE_CENTS;
  const state = cents == null ? '' : inTune ? t('tuner.inTune') : cents > 0 ? t('tuner.sharp') : t('tuner.flat');

  return (
    <div className="flex flex-col gap-3">
      {status === 'denied' || status === 'unsupported' || status === 'error' ? (
        <div className="rounded-[16px] bg-fill p-4 text-center">
          <Icon name="warning" className="mx-auto mb-2 text-warning" />
          <div className="text-[15px] font-semibold">{t(status === 'denied' ? 'tuner.denied' : status === 'unsupported' ? 'tuner.unsupported' : 'tuner.error')}</div>
          <p className="mt-1 text-[13px] text-fg2">{t(status === 'denied' ? 'tuner.deniedHelp' : 'tuner.errorHelp')}</p>
          <Button size="sm" variant="tinted" className="mt-3" onClick={() => void start()}>{t('tuner.retry')}</Button>
        </div>
      ) : (
        <>
          <div className="flex min-h-[118px] flex-col items-center justify-center">
            <div className={cx('flex items-start leading-none font-semibold tracking-tight transition-colors', !note && 'text-fg3', note && (inTune ? 'text-success' : 'text-fg'))}>
              <span className="text-[72px]">{note ? note.name : '—'}</span>
              {note && <span className="mt-2 ml-1 text-[26px] text-fg2">{note.octave}</span>}
            </div>
            <div className="tabular mt-1.5 flex items-center gap-3 text-[15px] text-fg2">
              <span>{reading ? `${reading.freq.toFixed(1)} Hz` : status === 'listening' ? t('tuner.listening') : t('tuner.starting')}</span>
              {cents != null && <span className={cx('font-semibold', inTune ? 'text-success' : 'text-danger')}>{cents > 0 ? '+' : cents < 0 ? '−' : ''}{Math.abs(Math.round(cents))} ¢</span>}
            </div>
          </div>
          <Scale cents={cents} active={status === 'listening'} />
          <div className="flex h-6 items-center justify-between px-3 text-[14px] font-semibold">
            <span className={cx(cents != null && cents < -IN_TUNE_CENTS ? 'text-danger' : 'text-fg3')}>◀ {t('tuner.flat')}</span>
            <span className={cx(inTune ? 'text-success' : 'text-transparent')} aria-live="polite">{state}</span>
            <span className={cx(cents != null && cents > IN_TUNE_CENTS ? 'text-danger' : 'text-fg3')}>{t('tuner.sharp')} ▶</span>
          </div>
          <div className="mx-auto h-1 w-24 overflow-hidden rounded-full bg-fill" aria-hidden>
            <div className="h-full bg-accent transition-[width] duration-100" style={{ width: `${level * 100}%` }} />
          </div>
        </>
      )}

      <div className="card mt-1 rounded-[16px] p-3">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('tuner.reference')}</span>
          <span className="tabular text-[17px] font-semibold">{t('tuner.refValue', { hz: ref.toFixed(ref % 1 ? 1 : 0) })}</span>
        </div>
        <div className="flex items-center gap-3">
          <StepButton dir={-1} size={40} label={t('tuner.refDown')} onStep={(d) => setRef(ref + d)} />
          <Slider label={t('tuner.reference')} value={ref} min={REF_MIN} max={REF_MAX} step={0.5} onChange={setRef} />
          <StepButton dir={1} size={40} label={t('tuner.refUp')} onStep={(d) => setRef(ref + d)} />
        </div>
        <div className="mt-1 flex justify-center gap-1.5">
          {[440, 442, 443].map((v) => (
            <button key={v} type="button" onClick={() => setRef(v)} className={cx('press h-8 rounded-full px-3 text-[13px] font-semibold tabular', ref === v ? 'bg-accent-soft text-accent' : 'text-fg2')}>{v} Hz</button>
          ))}
        </div>
      </div>
      {status === 'listening' && (
        <Button size="sm" className="self-center" onClick={stop}><Icon name="stop" size={14} fill />{t('tuner.stop')}</Button>
      )}
      {status === 'idle' && (
        <Button size="sm" variant="tinted" className="self-center" onClick={() => void start()}><Icon name="play" size={14} fill />{t('tuner.start')}</Button>
      )}
    </div>
  );
}
