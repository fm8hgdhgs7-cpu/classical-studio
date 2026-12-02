import { create } from 'zustand';
import { KV } from '@/lib/db';
import { uid } from '@/lib/id';

export type Section = 'projects' | 'audio' | 'video' | 'settings';
export type ThemePref = 'system' | 'light' | 'dark';
export type Accent = 'blue' | 'indigo' | 'gold' | 'crimson';

export interface Settings {
  theme: ThemePref;
  accent: Accent;
  snapping: boolean;
  exportSampleRate: number;
  exportBitDepth: 16 | 24 | 32;
  mp3Bitrate: number;
  videoExportHeight: number; // 0 = project resolution
  autoFollow: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  theme: 'system', accent: 'blue', snapping: true, exportSampleRate: 48000, exportBitDepth: 24,
  mp3Bitrate: 320_000, videoExportHeight: 1080, autoFollow: true,
};

export interface Toast { id: string; kind: 'info' | 'success' | 'error'; title: string; message?: string }
export interface ConfirmRequest {
  title: string; message: string; confirmLabel: string; destructive?: boolean; resolve: (ok: boolean) => void;
}
export interface PromptRequest { title: string; message?: string; value: string; confirmLabel: string; resolve: (v: string | null) => void }

interface AppState {
  section: Section;
  settings: Settings;
  toasts: Toast[];
  confirmReq: ConfirmRequest | null;
  promptReq: PromptRequest | null;
  setSection: (s: Section) => void;
  updateSettings: (p: Partial<Settings>) => void;
  loadSettings: () => Promise<void>;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
  confirm: (r: Omit<ConfirmRequest, 'resolve'>) => Promise<boolean>;
  prompt: (r: Omit<PromptRequest, 'resolve'>) => Promise<string | null>;
}

export const useApp = create<AppState>((set, get) => ({
  section: 'projects',
  settings: DEFAULT_SETTINGS,
  toasts: [],
  confirmReq: null,
  promptReq: null,
  setSection: (section) => set({ section }),
  updateSettings: (p) => {
    const settings = { ...get().settings, ...p };
    set({ settings });
    KV.set('settings', settings).catch(() => {});
  },
  loadSettings: async () => {
    try {
      const s = await KV.get<Settings>('settings');
      if (s) set({ settings: { ...DEFAULT_SETTINGS, ...s } });
    } catch { /* first run */ }
  },
  toast: (t) => {
    const id = uid();
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
    setTimeout(() => get().dismissToast(id), t.kind === 'error' ? 7000 : 3500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  confirm: (r) => new Promise((resolve) => set({ confirmReq: { ...r, resolve: (ok) => { set({ confirmReq: null }); resolve(ok); } } })),
  prompt: (r) => new Promise((resolve) => set({ promptReq: { ...r, resolve: (v) => { set({ promptReq: null }); resolve(v); } } })),
}));

export const toast = (t: Omit<Toast, 'id'>) => useApp.getState().toast(t);
export const toastError = (title: string, err: unknown) =>
  toast({ kind: 'error', title, message: err instanceof Error ? err.message : String(err) });
