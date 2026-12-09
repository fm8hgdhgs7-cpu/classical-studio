import { useState } from 'react';
import { Icon } from '@/ui/Icons';
import { IconButton, cx } from '@/ui/controls';
import { useSettings } from '@/store/settings';
import { useT } from '@/i18n';
import { useTool, type Tool } from './toolStore';
import { useInk } from './inkStore';
import { HIGHLIGHTER_SIZES, HIGHLIGHT_COLORS, PEN_COLORS, PEN_SIZES } from './geometry';
import type { InkColor } from '@/lib/types';

const COLORS: InkColor[] = ['red', 'yellow', 'blue', 'green'];

/**
 * Floating quick menu for Apple Pencil work: pen, highlighter, eraser, the four colours,
 * thickness, undo / redo. Safari does not expose Pencil Pro squeeze or double-tap, so this
 * on-screen bar (and the pen ⇄ eraser button) is the reliable equivalent.
 */
export function InkToolbar({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { tool, setTool } = useTool();
  const s = useSettings();
  const canUndo = useInk((x) => x.undoStack.length > 0);
  const canRedo = useInk((x) => x.redoStack.length > 0);
  const [dock, setDock] = useState<'top' | 'bottom'>('top');
  const colorTool = tool === 'highlighter' ? 'highlighter' : 'pen';
  const conf = s[colorTool];
  const sizes = colorTool === 'pen' ? PEN_SIZES : HIGHLIGHTER_SIZES;
  const palette = colorTool === 'pen' ? PEN_COLORS : HIGHLIGHT_COLORS;

  const toolBtn = (k: Exclude<Tool, 'none'>, icon: 'pencil' | 'highlighter' | 'eraser', label: string) => (
    <IconButton label={label} active={tool === k} onClick={() => setTool(k)} onPointerUp={(e) => e.currentTarget.blur()}>
      <Icon name={icon} size={22} />
    </IconButton>
  );

  return (
    <div
      className={cx('glass-strong anim-pop no-scrollbar scroll-x absolute left-1/2 z-30 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1 rounded-full px-2 py-1.5', dock === 'top' ? 'top-[calc(env(safe-area-inset-top)+64px)]' : 'bottom-[calc(env(safe-area-inset-bottom)+16px)]')}
      onPointerDown={(e) => e.stopPropagation()}
      role="toolbar" aria-label={t('ink.toolbar')}
    >
      {toolBtn('pen', 'pencil', t('ink.pen'))}
      {toolBtn('highlighter', 'highlighter', t('ink.highlighter'))}
      {toolBtn('eraser', 'eraser', t('ink.eraser'))}
      <div className="mx-1 h-7 w-px bg-sep" />
      {tool === 'eraser' ? (
        <div className="flex items-center gap-1 px-1">
          {(['stroke', 'partial'] as const).map((m) => (
            <button key={m} type="button" onClick={() => s.set({ eraserMode: m })}
              className={cx('press h-9 rounded-full px-3 text-[13px] font-medium', s.eraserMode === m ? 'bg-accent-soft text-accent' : 'text-fg2')}>
              {t(m === 'stroke' ? 'ink.eraseStroke' : 'ink.erasePartial')}
            </button>
          ))}
        </div>
      ) : (
        <>
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={t(`color.${c}`)} title={t(`color.${c}`)}
              onClick={() => { s.set({ [colorTool]: { ...conf, color: c } }); if (tool === 'none') setTool(colorTool); }}
              className="press flex h-11 w-9 items-center justify-center">
              <span className={cx('block h-[26px] w-[26px] rounded-full transition-shadow', conf.color === c && 'ring-[2.5px] ring-offset-2 ring-accent ring-offset-[var(--glass-strong)]')} style={{ background: palette[c] }} />
            </button>
          ))}
          <div className="mx-1 h-7 w-px bg-sep" />
          {sizes.map((z, i) => (
            <button key={z} type="button" aria-label={t('ink.thickness', { n: i + 1 })} title={t('ink.thickness', { n: i + 1 })}
              onClick={() => s.set({ [colorTool]: { ...conf, size: z } })}
              className={cx('press flex h-11 w-8 items-center justify-center rounded-full', conf.size === z && 'bg-accent-soft')}>
              <span className="block rounded-full bg-fg" style={{ width: 4 + i * 3, height: 4 + i * 3, opacity: conf.size === z ? 1 : 0.45 }} />
            </button>
          ))}
        </>
      )}
      <div className="mx-1 h-7 w-px bg-sep" />
      <IconButton label={t('ink.undo')} disabled={!canUndo} onClick={() => useInk.getState().undo()}><Icon name="undo" /></IconButton>
      <IconButton label={t('ink.redo')} disabled={!canRedo} onClick={() => useInk.getState().redo()}><Icon name="redo" /></IconButton>
      <IconButton label={t('ink.fingerDrawing')} active={s.fingerDrawing} onClick={() => s.set({ fingerDrawing: !s.fingerDrawing })}><Icon name="hand" /></IconButton>
      <IconButton label={t('ink.moveToolbar')} onClick={() => setDock(dock === 'top' ? 'bottom' : 'top')}><Icon name="dock" /></IconButton>
      <button type="button" onClick={onClose} className="press ml-1 h-9 rounded-full bg-accent px-4 text-[14px] font-semibold text-white">{t('common.done')}</button>
    </div>
  );
}
