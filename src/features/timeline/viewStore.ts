/** Per-studio timeline viewport (zoom + scroll) – UI state, not saved in the project. */
import { create } from 'zustand';
import type { TimelineKey } from '@/types/project';

export interface View { start: number; pps: number; width: number }

interface ViewState {
  views: Record<TimelineKey, View>;
  snapLine: number | null;
  setView: (k: TimelineKey, v: Partial<View>) => void;
  setSnapLine: (t: number | null) => void;
}

export const MIN_PPS = 0.2;
export const MAX_PPS = 48000; // ≈ 1 sample per pixel at 48 kHz

export const useView = create<ViewState>((set) => ({
  views: { audio: { start: 0, pps: 40, width: 800 }, video: { start: 0, pps: 40, width: 800 } },
  snapLine: null,
  setView: (k, v) => set((s) => {
    const cur = s.views[k];
    const next = { ...cur, ...v };
    next.pps = Math.min(MAX_PPS, Math.max(MIN_PPS, next.pps));
    next.start = Math.max(0, next.start);
    return { views: { ...s.views, [k]: next } };
  }),
  setSnapLine: (snapLine) => set({ snapLine }),
}));

/** Zoom keeping time `anchor` fixed at its current screen position. */
export function zoomAround(k: TimelineKey, factor: number, anchorTime?: number) {
  const { views, setView } = useView.getState();
  const v = views[k];
  const anchor = anchorTime ?? v.start + v.width / v.pps / 2;
  const x = (anchor - v.start) * v.pps;
  const pps = Math.min(MAX_PPS, Math.max(MIN_PPS, v.pps * factor));
  setView(k, { pps, start: anchor - x / pps });
}

export function zoomToFit(k: TimelineKey, duration: number) {
  const { views, setView } = useView.getState();
  const v = views[k];
  setView(k, { start: 0, pps: Math.max(MIN_PPS, (v.width - 40) / Math.max(1, duration)) });
}
