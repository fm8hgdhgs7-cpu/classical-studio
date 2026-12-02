/**
 * The open project, its undo/redo history, selection, clipboard and autosave.
 *
 * Every edit goes through `edit(key, mutator)`: the timeline is cloned, mutated,
 * and the previous version is pushed on the undo stack. Continuous gestures
 * (dragging a clip) call `checkpoint()` once, then `edit(..., { history: false })`
 * on every move, so a whole drag is a single undo step.
 */
import { create } from 'zustand';
import { ProjectsDB } from '@/lib/db';
import { migrateProject } from '@/lib/projectFactory';
import type { Project, Timeline, TimelineKey } from '@/types/project';
import type { ClipboardItem } from '@/features/timeline/timelineOps';

type HistoryEntry = { key: TimelineKey; timeline: Timeline } | { key: 'project'; project: Project };
const MAX_HISTORY = 200;

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';

interface ProjectState {
  project: Project | null;
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  selection: Set<string>; // clip ids
  selectedTrackId: string | null;
  selectedCutId: string | null;
  clipboard: ClipboardItem[];
  saveState: SaveState;
  saveError: string | null;

  open: (p: Project) => void;
  close: () => void;
  edit: (key: TimelineKey, mutator: (tl: Timeline) => void, opts?: { history?: boolean }) => void;
  editProject: (mutator: (p: Project) => void, opts?: { history?: boolean }) => void;
  checkpoint: (key: TimelineKey) => void;
  undo: () => void;
  redo: () => void;
  select: (ids: string[], additive?: boolean) => void;
  selectTrack: (id: string | null) => void;
  selectCut: (id: string | null) => void;
  setClipboard: (items: ClipboardItem[]) => void;
  saveNow: () => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useProject = create<ProjectState>((set, get) => {
  const scheduleSave = () => {
    set({ saveState: 'unsaved' });
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void get().saveNow(), 700);
  };

  const push = (entry: HistoryEntry) => {
    const undoStack = [...get().undoStack, entry];
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    set({ undoStack, redoStack: [] });
  };

  const applyEntry = (entry: HistoryEntry, from: 'undo' | 'redo') => {
    const p = get().project!;
    let inverse: HistoryEntry;
    let next: Project;
    if (entry.key === 'project') {
      inverse = { key: 'project', project: p };
      next = entry.project;
    } else {
      inverse = { key: entry.key, timeline: p[entry.key] };
      next = { ...p, [entry.key]: entry.timeline };
    }
    if (from === 'undo') set({ project: next, redoStack: [...get().redoStack, inverse], undoStack: get().undoStack.slice(0, -1) });
    else set({ project: next, undoStack: [...get().undoStack, inverse], redoStack: get().redoStack.slice(0, -1) });
    scheduleSave();
  };

  return {
    project: null, undoStack: [], redoStack: [], selection: new Set(), selectedTrackId: null, selectedCutId: null,
    clipboard: [], saveState: 'saved', saveError: null,

    open: (p) => set({ project: migrateProject(p), undoStack: [], redoStack: [], selection: new Set(), selectedTrackId: null, selectedCutId: null, saveState: 'saved' }),
    close: () => { void get().saveNow(); set({ project: null, undoStack: [], redoStack: [], selection: new Set() }); },

    edit: (key, mutator, opts) => {
      const p = get().project;
      if (!p) return;
      const draft = structuredClone(p[key]);
      mutator(draft);
      if (opts?.history !== false) push({ key, timeline: p[key] });
      set({ project: { ...p, [key]: draft } });
      scheduleSave();
    },
    editProject: (mutator, opts) => {
      const p = get().project;
      if (!p) return;
      const draft = structuredClone(p);
      mutator(draft);
      if (opts?.history !== false) push({ key: 'project', project: p });
      set({ project: draft });
      scheduleSave();
    },
    checkpoint: (key) => { const p = get().project; if (p) push({ key, timeline: p[key] }); },
    undo: () => { const e = get().undoStack.at(-1); if (e && get().project) applyEntry(e, 'undo'); },
    redo: () => { const e = get().redoStack.at(-1); if (e && get().project) applyEntry(e, 'redo'); },

    select: (ids, additive) => {
      const sel = additive ? new Set(get().selection) : new Set<string>();
      for (const id of ids) { if (additive && sel.has(id)) sel.delete(id); else sel.add(id); }
      set({ selection: sel, selectedCutId: null });
    },
    selectTrack: (id) => set({ selectedTrackId: id }),
    selectCut: (id) => set({ selectedCutId: id, selection: new Set() }),
    setClipboard: (clipboard) => set({ clipboard }),

    saveNow: async () => {
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
      const p = get().project;
      if (!p || get().saveState === 'saved') return;
      set({ saveState: 'saving' });
      try {
        const toSave = { ...p, updatedAt: Date.now() };
        await ProjectsDB.put(toSave);
        // keep the in-memory doc's timestamp in sync without creating history
        if (get().project?.id === p.id && get().project === p) set({ project: toSave });
        set({ saveState: get().project === toSave || get().project === p ? 'saved' : 'unsaved', saveError: null });
      } catch (e) {
        set({ saveState: 'error', saveError: e instanceof Error ? e.message : String(e) });
      }
    },
  };
});

// Never lose work: flush pending saves when the app is hidden or closed.
if (typeof window !== 'undefined') {
  const flush = () => { void useProject.getState().saveNow(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
}
