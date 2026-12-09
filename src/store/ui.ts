import { create } from 'zustand';

export type Section = 'home' | 'library' | 'practice' | 'search' | 'recent' | 'favorites' | 'settings';

export interface Toast { id: number; kind: 'info' | 'success' | 'error'; text: string; action?: { label: string; run: () => void } }

export interface ReaderRequest {
  docId: string;
  /** 1-based page range of a practice exercise. */
  range?: { from: number; to: number } | null;
  /** Opened from a running practice session. */
  fromPractice?: boolean;
}

interface UiState {
  section: Section;
  /** Folder shown in Library (null = root). */
  folderId: string | null;
  reader: ReaderRequest | null;
  toasts: Toast[];
  go: (s: Section) => void;
  openFolder: (id: string | null) => void;
  openReader: (r: ReaderRequest) => void;
  closeReader: () => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
}

let n = 0;

export const useUi = create<UiState>((set) => ({
  section: 'home',
  folderId: null,
  reader: null,
  toasts: [],
  go: (section) => set({ section }),
  openFolder: (folderId) => set({ folderId, section: 'library' }),
  openReader: (reader) => set({ reader }),
  closeReader: () => set({ reader: null }),
  toast: (t) => {
    const id = ++n;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...t, id }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.action ? 6000 : 3200);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));
