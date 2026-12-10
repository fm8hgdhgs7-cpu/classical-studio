import type { ReactNode } from 'react';
import { Icon } from '@/ui/Icons';
import { Menu, cx, type MenuItem } from '@/ui/controls';
import { useT, plural } from '@/i18n';
import type { Doc, Folder } from '@/lib/types';
import { FolderIcon } from './FolderSheet';
import { useThumb } from './useThumb';

/** Selection circle: empty ring, or filled with a tick (V) when selected. */
function Check({ on, size = 26 }: { on: boolean; size?: number }) {
  return (
    <span style={{ width: size, height: size }}
      className={cx('anim-pop flex items-center justify-center rounded-full border-2 shadow-[0_1px_4px_rgba(0,0,0,.25)] transition-colors', on ? 'border-white bg-accent text-white' : 'border-white bg-black/20 backdrop-blur')}>
      {on && <Icon name="check" size={size * 0.58} strokeWidth={3} />}
    </span>
  );
}
/** In selection mode every tile shows the circle at its bottom centre. */
const tileCheck = 'pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2';

function More({ items }: { items: MenuItem[] }) {
  const t = useT();
  return (
    <Menu items={items} trigger={(toggle) => (
      <button type="button" aria-label={t('common.more')} onClick={(e) => { e.stopPropagation(); toggle(); }} onPointerDown={(e) => e.stopPropagation()}
        className="press flex h-9 w-9 items-center justify-center rounded-full text-fg2 hover:bg-fill">
        <Icon name="ellipsis" size={20} />
      </button>
    )} />
  );
}

interface ItemProps {
  selecting: boolean; selected: boolean; onOpen: () => void; onToggle: () => void; menu: MenuItem[];
  drag?: Record<string, unknown>; dropHint?: 'into' | 'before' | 'after' | null; dragging?: boolean; subtitle?: ReactNode;
}

export function DocThumb({ doc, className }: { doc: Doc; className?: string }) {
  const url = useThumb(doc.fileId);
  return (
    <div className={cx('relative overflow-hidden rounded-[8px] bg-white shadow-[0_1px_3px_rgba(0,0,0,.08),0_0_0_.5px_rgba(0,0,0,.08)]', className)}>
      {url ? <img src={url} alt="" draggable={false} className="h-full w-full object-cover object-top" /> : <div className="flex h-full w-full items-center justify-center text-fg3"><Icon name="doc" size={28} /></div>}
    </div>
  );
}

const hintCls = (h: ItemProps['dropHint']) => cx(
  h === 'into' && 'ring-[3px] ring-accent bg-accent-soft',
  h === 'before' && 'shadow-[-4px_0_0_0_var(--accent)]',
  h === 'after' && 'shadow-[4px_0_0_0_var(--accent)]',
);

export function DocTile({ doc, ...p }: ItemProps & { doc: Doc }) {
  const t = useT();
  return (
    <div {...p.drag} data-item-id={doc.id} data-item-kind="doc"
      className={cx('group relative flex flex-col rounded-[16px] p-2 transition-[opacity,box-shadow,background-color]', p.dragging && 'opacity-40', p.selected && 'bg-accent-soft', hintCls(p.dropHint))}>
      <button type="button" onClick={p.selecting ? p.onToggle : p.onOpen} className="press relative block aspect-[3/4] w-full" aria-label={doc.name}>
        <DocThumb doc={doc} className="h-full w-full" />
        {doc.favorite && <span className="absolute top-1.5 left-1.5 rounded-full bg-white/90 p-1 text-warning shadow"><Icon name="star" size={13} fill /></span>}
        {p.selecting && <span className={tileCheck} data-check={p.selected ? 'on' : 'off'}><Check on={p.selected} /></span>}
      </button>
      <div className="mt-2 flex items-start gap-1">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={p.selecting ? p.onToggle : p.onOpen}>
          <div className="line-clamp-2 text-[14px] leading-tight font-medium">{doc.name}</div>
          <div className="mt-0.5 truncate text-[12px] text-fg2">{p.subtitle ?? (doc.composer || plural(t, 'n.pages', doc.pageCount))}</div>
        </button>
        {!p.selecting && <More items={p.menu} />}
      </div>
    </div>
  );
}

export function DocRow({ doc, ...p }: ItemProps & { doc: Doc }) {
  const t = useT();
  return (
    <div {...p.drag} data-item-id={doc.id} data-item-kind="doc"
      className={cx('flex items-center gap-3 rounded-[14px] px-2 py-1.5 transition-colors', p.dragging && 'opacity-40', p.selected && 'bg-accent-soft', p.dropHint === 'into' && 'ring-2 ring-accent', p.dropHint === 'before' && 'shadow-[0_-3px_0_0_var(--accent)]', p.dropHint === 'after' && 'shadow-[0_3px_0_0_var(--accent)]')}>
      {p.selecting && <button type="button" onClick={p.onToggle} aria-label={doc.name} data-check={p.selected ? 'on' : 'off'}><Check on={p.selected} /></button>}
      <button type="button" onClick={p.selecting ? p.onToggle : p.onOpen} className="press flex min-w-0 flex-1 items-center gap-3 text-left">
        <DocThumb doc={doc} className="h-14 w-11 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 truncate text-[15px] font-medium">{doc.favorite && <Icon name="star" size={13} fill className="shrink-0 text-warning" />}<span className="truncate">{doc.name}</span></div>
          <div className="truncate text-[12.5px] text-fg2">{p.subtitle ?? [doc.composer, plural(t, 'n.pages', doc.pageCount)].filter(Boolean).join(' · ')}</div>
        </div>
      </button>
      {!p.selecting && <More items={p.menu} />}
    </div>
  );
}

export function FolderTile({ folder, count, ...p }: ItemProps & { folder: Folder; count: number }) {
  const t = useT();
  return (
    <div {...p.drag} data-item-id={folder.id} data-item-kind="folder"
      className={cx('relative flex flex-col items-center rounded-[18px] p-3 transition-[opacity,box-shadow,background-color]', p.dragging && 'opacity-40', p.selected && 'bg-accent-soft', hintCls(p.dropHint))}>
      <button type="button" onClick={p.selecting ? p.onToggle : p.onOpen} className="press relative flex w-full flex-col items-center" aria-label={folder.name}>
        <FolderIcon color={folder.color} emoji={folder.emoji} size={92} />
        {p.selecting && <span className={cx(tileCheck, 'bottom-1')} data-check={p.selected ? 'on' : 'off'}><Check on={p.selected} /></span>}
      </button>
      <div className="mt-1.5 flex w-full items-start justify-center gap-0.5">
        <button type="button" className="min-w-0 flex-1 text-center" onClick={p.selecting ? p.onToggle : p.onOpen}>
          <div className="truncate text-[14.5px] font-medium">{folder.name}</div>
          <div className="text-[12px] text-fg2">{plural(t, 'n.items', count)}</div>
        </button>
        {!p.selecting && <div className="-mr-1"><More items={p.menu} /></div>}
      </div>
    </div>
  );
}

export function FolderRow({ folder, count, ...p }: ItemProps & { folder: Folder; count: number }) {
  const t = useT();
  return (
    <div {...p.drag} data-item-id={folder.id} data-item-kind="folder"
      className={cx('flex items-center gap-3 rounded-[14px] px-2 py-1.5 transition-colors', p.dragging && 'opacity-40', p.selected && 'bg-accent-soft', p.dropHint === 'into' && 'bg-accent-soft ring-2 ring-accent', p.dropHint === 'before' && 'shadow-[0_-3px_0_0_var(--accent)]', p.dropHint === 'after' && 'shadow-[0_3px_0_0_var(--accent)]')}>
      {p.selecting && <button type="button" onClick={p.onToggle} aria-label={folder.name} data-check={p.selected ? 'on' : 'off'}><Check on={p.selected} /></button>}
      <button type="button" onClick={p.selecting ? p.onToggle : p.onOpen} className="press flex min-w-0 flex-1 items-center gap-3 text-left">
        <div className="flex w-11 justify-center"><FolderIcon color={folder.color} emoji={folder.emoji} size={44} /></div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-medium">{folder.name}</div>
          <div className="text-[12.5px] text-fg2">{plural(t, 'n.items', count)}</div>
        </div>
        {!p.selecting && <Icon name="chevronRight" size={18} className="text-fg3" />}
      </button>
      {!p.selecting && <More items={p.menu} />}
    </div>
  );
}
