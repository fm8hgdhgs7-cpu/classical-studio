import { useEffect, useRef } from 'react';
import { cx } from '@/ui/controls';
import { useT } from '@/i18n';

const ROW = 46;

/** iPhone-style scrolling picker (scroll-snap), the selected value shown large in turquoise. */
export function DurationWheel({ values, value, onChange }: { values: number[]; value: number; onChange: (v: number) => void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const settle = useRef(0);
  const idx = Math.max(0, values.indexOf(value));

  useEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / ROW) !== idx) el.scrollTo({ top: idx * ROW });
  }, [idx]);

  const onScroll = () => {
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(values.length - 1, Math.round(el.scrollTop / ROW)));
      if (values[i] !== value) onChange(values[i]);
    }, 80);
  };

  return (
    <div className="relative mx-auto w-full max-w-[280px] select-none" style={{ height: ROW * 5 }} role="listbox" aria-label={t('practice.duration')}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' && idx < values.length - 1) { e.preventDefault(); onChange(values[idx + 1]); }
        if (e.key === 'ArrowUp' && idx > 0) { e.preventDefault(); onChange(values[idx - 1]); }
      }} tabIndex={0}>
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[46px] -translate-y-1/2 rounded-[12px] bg-accent-soft" />
      <div ref={ref} onScroll={onScroll} className="wheel wheel-mask no-scrollbar scroll-y relative h-full" style={{ paddingTop: ROW * 2, paddingBottom: ROW * 2 }}>
        {values.map((v, i) => (
          <button key={v} type="button" role="option" aria-selected={i === idx} onClick={() => onChange(v)}
            className={cx('flex w-full items-center justify-center gap-2 transition-all duration-150', i === idx ? 'text-[26px] font-semibold text-accent' : 'text-[19px] text-fg2')} style={{ height: ROW }}>
            <span className="tabular">{v}</span><span className="text-[15px] font-medium">{t('practice.min')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
