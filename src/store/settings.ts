import { create } from 'zustand';
import { kvGet, kvSet } from '@/lib/db';
import type { InkColor } from '@/lib/types';

export type Lang = 'it' | 'en';
export type Theme = 'light' | 'dark' | 'system';
export type SortMode = 'manual' | 'name' | 'composer' | 'added' | 'opened';
export type EraserMode = 'stroke' | 'partial';
export type TimeSig = '1/4' | '2/4' | '3/4' | '4/4' | '5/4' | '2/2' | '3/8' | '6/8' | '9/8' | '12/8';

export interface Settings {
  lang: Lang;
  theme: Theme;
  defaultView: 'single' | 'double';
  tapToTurn: boolean;
  swipeToTurn: boolean;
  pageAnimation: boolean;
  pedalNext: string[];
  pedalPrev: string[];
  metronome: { bpm: number; volume: number; sig: TimeSig };
  tunerRef: number;
  pen: { color: InkColor; size: number };
  highlighter: { color: InkColor; size: number };
  eraserMode: EraserMode;
  fingerDrawing: boolean;
  libraryView: 'grid' | 'list';
  sort: SortMode;
  sidebarCollapsed: boolean;
}

const sysLang = (): Lang => (navigator.language?.toLowerCase().startsWith('it') ? 'it' : 'en');

export const defaultSettings = (): Settings => ({
  lang: sysLang(),
  theme: 'light',
  defaultView: 'single',
  tapToTurn: true,
  swipeToTurn: true,
  pageAnimation: true,
  // Most Bluetooth page-turner pedals send arrow keys or Page Up/Down.
  pedalNext: ['ArrowRight', 'PageDown'],
  pedalPrev: ['ArrowLeft', 'PageUp'],
  metronome: { bpm: 80, volume: 0.8, sig: '4/4' },
  tunerRef: 442,
  pen: { color: 'red', size: 1.6 },
  highlighter: { color: 'yellow', size: 12 },
  eraserMode: 'stroke',
  fingerDrawing: false,
  libraryView: 'grid',
  sort: 'manual',
  sidebarCollapsed: false,
});

interface SettingsState extends Settings {
  loaded: boolean;
  load: () => Promise<void>;
  set: (patch: Partial<Settings>) => void;
}

const KEY = 'settings';

export const useSettings = create<SettingsState>((set, get) => ({
  ...defaultSettings(),
  loaded: false,
  async load() {
    const saved = await kvGet<Partial<Settings>>(KEY);
    set({ ...defaultSettings(), ...saved, loaded: true });
  },
  set(patch) {
    set(patch);
    const { loaded: _l, load: _a, set: _b, ...rest } = get();
    void kvSet(KEY, rest);
  },
}));
