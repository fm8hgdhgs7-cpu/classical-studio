import { useRef, useState } from 'react';

/**
 * Vertical drag-to-reorder driven by a handle (works with finger, Pencil and mouse).
 * Returns the live order while dragging and commits it on release.
 */
export function useSortable<T extends { id: string }>(items: T[], onReorder: (ids: string[]) => void) {
  const [drag, setDrag] = useState<{ id: string; dy: number; to: number } | null>(null);
  const meta = useRef<{ startY: number; from: number; rects: DOMRect[] } | null>(null);
  const container = useRef<HTMLDivElement>(null);

  const handle = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const rows = [...(container.current?.querySelectorAll<HTMLElement>('[data-sort-row]') ?? [])];
      meta.current = { startY: e.clientY, from: items.findIndex((x) => x.id === id), rects: rows.map((r) => r.getBoundingClientRect()) };
      setDrag({ id, dy: 0, to: meta.current.from });
    },
    onPointerMove: (e: React.PointerEvent) => {
      const m = meta.current;
      if (!m || !drag) return;
      const dy = e.clientY - m.startY;
      const center = m.rects[m.from].top + m.rects[m.from].height / 2 + dy;
      let to = m.rects.findIndex((r) => center < r.top + r.height / 2);
      if (to < 0) to = m.rects.length - 1;
      else if (to > m.from) to -= 1;
      setDrag({ id: drag.id, dy, to });
    },
    onPointerUp: () => {
      const m = meta.current;
      if (m && drag && drag.to !== m.from) {
        const ids = items.map((x) => x.id);
        ids.splice(m.from, 1);
        ids.splice(drag.to, 0, drag.id);
        onReorder(ids);
      }
      meta.current = null;
      setDrag(null);
    },
    onPointerCancel: () => { meta.current = null; setDrag(null); },
    style: { touchAction: 'none' as const },
  });

  /** Visual offset of a row while another row is dragged over it. */
  const offset = (id: string): number => {
    const m = meta.current;
    if (!drag || !m) return 0;
    if (id === drag.id) return drag.dy;
    const i = items.findIndex((x) => x.id === id);
    const h = m.rects[m.from].height + 8;
    if (m.from < drag.to && i > m.from && i <= drag.to) return -h;
    if (m.from > drag.to && i < m.from && i >= drag.to) return h;
    return 0;
  };

  return { container, handle, offset, dragging: drag?.id ?? null };
}
