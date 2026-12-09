/**
 * Touch-friendly drag and drop for the library (HTML5 drag-and-drop doesn't work with touch
 * on iPad Safari). Long-press (touch) or drag (mouse / trackpad) an item, then drop it:
 *  - on a folder → move into it
 *  - between items of the same kind → manual reordering
 */
import { useEffect, useRef, useState } from 'react';

export type DragKind = 'doc' | 'folder';
export interface DragPayload { kind: DragKind; ids: string[]; label: string }
export type DropTarget = { type: 'into'; folderId: string | null } | { type: 'reorder'; kind: DragKind; id: string; after: boolean } | null;

export interface DragState { payload: DragPayload; x: number; y: number; target: DropTarget }

const LONG_PRESS = 380;

export function useLibraryDrag(onDrop: (p: DragPayload, t: Exclude<DropTarget, null>) => void, canReorder: boolean) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;
  const start = useRef<{ x: number; y: number; id: number; timer: number; payload: () => DragPayload; mouse: boolean } | null>(null);
  const suppressClick = useRef(false);

  const findTarget = (x: number, y: number, p: DragPayload): DropTarget => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!el) return null;
    const into = el.closest<HTMLElement>('[data-drop-into]');
    const item = el.closest<HTMLElement>('[data-item-id]');
    if (item) {
      const kind = item.dataset.itemKind as DragKind;
      const id = item.dataset.itemId!;
      const r = item.getBoundingClientRect();
      if (kind === 'folder' && !p.ids.includes(id)) {
        // Centre of a folder = drop inside; edges = reorder (folders only).
        const fx = (x - r.left) / r.width;
        if (p.kind === 'doc' || !canReorder || (fx > 0.25 && fx < 0.75)) return { type: 'into', folderId: id };
      }
      if (canReorder && kind === p.kind && !p.ids.includes(id)) {
        const horizontal = r.width < window.innerWidth * 0.6;
        const after = horizontal ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
        return { type: 'reorder', kind, id, after };
      }
      return null;
    }
    if (into) return { type: 'into', folderId: into.dataset.dropInto || null };
    return null;
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      const d = dragRef.current;
      if (d) {
        setDrag({ ...d, x: e.clientX, y: e.clientY, target: findTarget(e.clientX, e.clientY, d.payload) });
        return;
      }
      const dist = Math.hypot(e.clientX - s.x, e.clientY - s.y);
      if (s.mouse && dist > 6) begin(e.clientX, e.clientY);
      else if (!s.mouse && dist > 10) { clearTimeout(s.timer); start.current = null; } // it's a scroll
    };
    const up = (e: PointerEvent) => {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      clearTimeout(s.timer);
      start.current = null;
      const d = dragRef.current;
      if (d) {
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 50);
        setDrag(null);
        if (d.target) onDrop(d.payload, d.target);
      }
    };
    // While dragging with a finger, the list must not scroll.
    const touchMove = (e: TouchEvent) => { if (dragRef.current) e.preventDefault(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    document.addEventListener('touchmove', touchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.removeEventListener('touchmove', touchMove);
    };
  });

  function begin(x: number, y: number) {
    const s = start.current;
    if (!s) return;
    const payload = s.payload();
    setDrag({ payload, x, y, target: null });
  }

  /** Spread on an item: `{...bind(() => payload)}` */
  const bind = (payload: () => DragPayload) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button > 0) return;
      const mouse = e.pointerType === 'mouse';
      const s = { x: e.clientX, y: e.clientY, id: e.pointerId, timer: 0, payload, mouse };
      if (!mouse) s.timer = window.setTimeout(() => begin(s.x, s.y), LONG_PRESS);
      start.current = s;
    },
    onClickCapture: (e: React.MouseEvent) => { if (suppressClick.current) { e.stopPropagation(); e.preventDefault(); } },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  return { drag, bind };
}
