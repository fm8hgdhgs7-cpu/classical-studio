import { useEffect, useRef, useState } from 'react';
import { renderRegion, type PDFDocumentProxy } from '@/lib/pdf';
import { Button, Segmented, Toggle, cx } from '@/ui/controls';
import { useT } from '@/i18n';
import { applySplit, clearSplit, type SplitMap } from './frames';

/**
 * Split-page settings: drag the dividing line on a preview of the page, then apply it to this
 * page, all pages or a range. Nothing is written into the PDF and nothing is remembered when
 * the document is closed: split mode is always switched on by hand.
 */
export function SplitEditor({ pdf, page, pageCount, split, active, onChange, onActive }: {
  pdf: PDFDocumentProxy; page: number; pageCount: number; split: SplitMap; active: boolean;
  onChange: (s: SplitMap) => void; onActive: (on: boolean) => void;
}) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(split[page] ?? 0.5);
  const [scope, setScope] = useState<'page' | 'all' | 'range'>('page');
  const [from, setFrom] = useState(page);
  const [to, setTo] = useState(Math.min(pageCount, page + 3));
  const [size, setSize] = useState({ w: 200, h: 280 });

  useEffect(() => { setRatio(split[page] ?? 0.5); setFrom(page); }, [page]); // eslint-disable-line
  useEffect(() => {
    let cancelled = false;
    const signal = { cancelled: false };
    pdf.getPage(page).then(async (p) => {
      if (cancelled || !canvas.current) return;
      const vp = p.getViewport({ scale: 1 });
      const w = 200, h = (vp.height / vp.width) * w;
      setSize({ w, h });
      await renderRegion(p, canvas.current, w, 0, vp.height, signal);
    }).catch(() => {});
    return () => { cancelled = true; signal.cancelled = true; };
  }, [pdf, page]);

  const drag = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setRatio(Math.min(0.85, Math.max(0.15, (e.clientY - r.top) / r.height)));
  };

  const apply = () => {
    const pages = scope === 'page' ? [page] : scope === 'all' ? Array.from({ length: pageCount }, (_, i) => i + 1)
      : Array.from({ length: Math.max(0, Math.min(to, pageCount) - Math.max(1, from) + 1) }, (_, i) => Math.max(1, from) + i);
    onChange(applySplit(split, pages, Math.round(ratio * 1000) / 1000));
    onActive(true);
  };
  const count = Object.keys(split).length;

  return (
    <div className="flex gap-4">
      <div
        ref={box}
        className="relative shrink-0 cursor-row-resize touch-none overflow-hidden rounded-[6px] bg-white shadow-[0_0_0_.5px_var(--sep),0_2px_10px_rgba(0,0,0,.08)]"
        style={{ width: size.w, height: size.h }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
        onPointerMove={(e) => { if (e.buttons || e.pointerType !== 'mouse') if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); }}
        aria-label={t('split.dragLine')}
      >
        <canvas ref={canvas} style={{ width: size.w, height: size.h }} />
        <div className="absolute inset-x-0 top-0 bg-accent/8" style={{ height: `${ratio * 100}%` }}>
          <span className="absolute top-1.5 left-1.5 rounded bg-accent px-1.5 text-[10px] font-bold text-white">1</span>
        </div>
        <span className="absolute left-1.5 rounded bg-sky px-1.5 text-[10px] font-bold text-white" style={{ top: `calc(${ratio * 100}% + 6px)` }}>2</span>
        <div className="absolute inset-x-0 h-0 border-t-2 border-dashed border-accent" style={{ top: `${ratio * 100}%` }}>
          <span className="absolute top-1/2 left-1/2 h-5 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow" />
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[15px] font-medium">{t('split.mode')}</div>
            <div className="text-[12.5px] text-fg2">{count ? t('split.pagesSplit', { n: count }) : t('split.none')}</div>
          </div>
          <Toggle checked={active} onChange={onActive} label={t('split.mode')} />
        </div>
        <div className="text-[13px] text-fg2">{t('split.position', { n: Math.round(ratio * 100) })}</div>
        <Segmented value={scope} onChange={setScope} className="[&>button]:px-1 [&>button]:text-[12px]" options={[
          { value: 'page', label: t('split.thisPage') }, { value: 'range', label: t('split.range') }, { value: 'all', label: t('split.all') },
        ]} />
        {scope === 'range' && (
          <div className="flex items-center gap-2 text-[14px]">
            <span className="text-fg2">{t('split.from')}</span>
            <input type="number" inputMode="numeric" min={1} max={pageCount} value={from} onChange={(e) => setFrom(Number(e.target.value))} className="h-9 w-16 rounded-[9px] bg-fill px-2 text-center tabular outline-none" aria-label={t('split.from')} />
            <span className="text-fg2">{t('split.to')}</span>
            <input type="number" inputMode="numeric" min={1} max={pageCount} value={to} onChange={(e) => setTo(Number(e.target.value))} className="h-9 w-16 rounded-[9px] bg-fill px-2 text-center tabular outline-none" aria-label={t('split.to')} />
          </div>
        )}
        <Button variant="primary" size="sm" onClick={apply}>{t('split.apply')}</Button>
        <div className={cx('flex flex-wrap gap-2', !count && 'hidden')}>
          {split[page] != null && <Button size="sm" onClick={() => onChange(clearSplit(split, [page]))}>{t('split.removePage')}</Button>}
          <Button size="sm" onClick={() => { onChange(clearSplit(split, 'all')); onActive(false); }}>{t('split.clear')}</Button>
        </div>
      </div>
    </div>
  );
}
