import { useEffect, useRef } from 'react';
import { Icon, type IconName } from '@/ui/Icons';
import { Button, Segmented, cx } from '@/ui/controls';
import { useT } from '@/i18n';
import { MetronomePanel } from '@/features/tools/MetronomePanel';
import { TunerPanel } from '@/features/tools/TunerPanel';
import { useTool } from '@/features/annotate/toolStore';
import { useSettings } from '@/store/settings';
import type { PDFDocumentProxy } from '@/lib/pdf';
import type { ViewMode } from '@/lib/types';
import { SplitEditor } from './SplitEditor';
import type { SplitMap } from './frames';

export type MenuTab = 'metronome' | 'tuner' | 'view' | 'annotate' | 'document';

/**
 * The floating three-dot popover: metronome, tuner, display modes, split settings,
 * annotation tools and document actions, all without leaving the score.
 * It sits at the top-right edge, so the music underneath stays visible.
 */
export function ToolMenu(p: {
  tab: MenuTab; setTab: (t: MenuTab) => void; onClose: () => void;
  pdf: PDFDocumentProxy; page: number; pageCount: number;
  mode: ViewMode; setMode: (m: ViewMode) => void;
  split: SplitMap; setSplit: (s: SplitMap) => void;
  onGoTo: (page: number) => void; onExport: () => void; onInfo: () => void; exporting: boolean;
  onAnnotate: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const tool = useTool();
  const s = useSettings();

  const onClose = useRef(p.onClose);
  onClose.current = p.onClose;
  useEffect(() => {
    const close = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      // Pencil strokes on the score don't dismiss the menu; finger taps elsewhere do.
      if (e.pointerType === 'pen') return;
      if (!ref.current?.contains(el) && !el.closest('[data-menu-trigger]') && !el.closest('[data-modal]')) onClose.current();
    };
    // Capture phase: Escape closes the menu only, never the reader underneath it.
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[data-modal]')) { e.stopPropagation(); onClose.current(); } };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', close, true); window.removeEventListener('keydown', esc, true); };
  }, []);

  const tabs: { k: MenuTab; icon: IconName; label: string }[] = [
    { k: 'metronome', icon: 'metronome', label: t('menu.metronome') },
    { k: 'tuner', icon: 'tuner', label: t('menu.tuner') },
    { k: 'view', icon: 'split', label: t('menu.view') },
    { k: 'annotate', icon: 'pencil', label: t('menu.annotate') },
    { k: 'document', icon: 'doc', label: t('menu.document') },
  ];

  return (
    <div
      ref={ref}
      className="glass-strong anim-pop absolute top-[calc(env(safe-area-inset-top)+62px)] right-3 z-40 flex max-h-[calc(100%-80px)] w-[min(440px,calc(100vw-24px))] origin-top-right flex-col overflow-hidden rounded-[24px]"
      onPointerDown={(e) => e.stopPropagation()}
      role="dialog" aria-label={t('menu.title')}
    >
      <div className="flex gap-1 px-2 pt-2" role="tablist">
        {tabs.map((x) => (
          <button key={x.k} type="button" role="tab" aria-selected={p.tab === x.k} onClick={() => p.setTab(x.k)}
            className={cx('press flex flex-1 flex-col items-center gap-0.5 rounded-[14px] py-1.5 text-[11px] font-medium', p.tab === x.k ? 'bg-accent-soft text-accent' : 'text-fg2')}>
            <Icon name={x.icon} size={21} />{x.label}
          </button>
        ))}
      </div>
      <div className="scroll-y px-5 pt-4 pb-5">
        {p.tab === 'metronome' && <MetronomePanel />}
        {p.tab === 'tuner' && <TunerPanel />}
        {p.tab === 'view' && (
          <div className="flex flex-col gap-4">
            <div>
              <div className="mb-1.5 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('view.mode')}</div>
              <Segmented value={p.mode} onChange={p.setMode} options={[
                { value: 'single', label: <><Icon name="single" size={16} />{t('view.single')}</> },
                { value: 'double', label: <><Icon name="double" size={16} />{t('view.double')}</> },
                { value: 'split', label: <><Icon name="split" size={16} />{t('view.split')}</> },
              ]} />
            </div>
            <div>
              <div className="mb-1.5 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{t('split.title')}</div>
              <SplitEditor pdf={p.pdf} page={p.page} pageCount={p.pageCount} split={p.split} active={p.mode === 'split'}
                onChange={p.setSplit} onActive={(on) => p.setMode(on ? 'split' : s.defaultView)} />
            </div>
          </div>
        )}
        {p.tab === 'annotate' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              {([['pen', 'pencil'], ['highlighter', 'highlighter'], ['eraser', 'eraser']] as const).map(([k, ic]) => (
                <button key={k} type="button" onClick={() => { tool.setTool(k); p.onAnnotate(); }}
                  className={cx('press flex flex-col items-center gap-1 rounded-[14px] py-3 text-[13px] font-medium', tool.tool === k ? 'bg-accent text-white' : 'bg-fill')}>
                  <Icon name={ic} size={24} />{t(`ink.${k}`)}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between rounded-[14px] bg-fill px-3 py-2.5">
              <span className="text-[14px]">{t('ink.eraserMode')}</span>
              <Segmented className="w-[220px]" value={s.eraserMode} onChange={(v) => s.set({ eraserMode: v })} options={[{ value: 'stroke', label: t('ink.eraseStroke') }, { value: 'partial', label: t('ink.erasePartial') }]} />
            </div>
            <div className="flex items-center justify-between rounded-[14px] bg-fill px-3 py-2.5">
              <span className="text-[14px]">{t('ink.fingerDrawing')}</span>
              <Segmented className="w-[220px]" value={s.fingerDrawing ? 'on' : 'off'} onChange={(v) => s.set({ fingerDrawing: v === 'on' })} options={[{ value: 'off', label: t('ink.pencilOnly') }, { value: 'on', label: t('ink.pencilAndFinger') }]} />
            </div>
            <p className="text-[12.5px] leading-snug text-fg2">{t('ink.pencilNote')}</p>
          </div>
        )}
        {p.tab === 'document' && (
          <div className="flex flex-col gap-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-[14px]">
                <span className="text-fg2">{t('doc.goToPage')}</span>
                <span className="tabular font-semibold">{p.page} / {p.pageCount}</span>
              </div>
              <input type="range" className="slider" min={1} max={p.pageCount} value={p.page} aria-label={t('doc.goToPage')}
                style={{ ['--fill-pct' as string]: `${p.pageCount > 1 ? ((p.page - 1) / (p.pageCount - 1)) * 100 : 100}%` }}
                onChange={(e) => p.onGoTo(Number(e.target.value))} />
            </div>
            <Button variant="tinted" onClick={p.onExport} disabled={p.exporting}><Icon name="share" size={18} />{p.exporting ? t('doc.exporting') : t('doc.exportAnnotated')}</Button>
            <Button onClick={p.onInfo}><Icon name="info" size={18} />{t('doc.info')}</Button>
          </div>
        )}
      </div>
    </div>
  );
}
