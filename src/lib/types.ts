/** Classico data model. Every record that syncs carries `rev` (server revision it is based on) and `dirty`. */

export type FolderColor = 'lightblue' | 'turquoise' | 'darkblue' | 'purple' | 'green' | 'yellow' | 'orange' | 'red' | 'grey';

export interface SyncMeta {
  /** Last server revision this record was based on (0 = never uploaded). */
  rev: number;
  /** Local changes not yet uploaded. */
  dirty: boolean;
  updatedAt: number;
  /** Soft delete, so deletions can be synced. */
  deleted?: boolean;
}

export interface Folder extends SyncMeta {
  id: string;
  name: string;
  parentId: string | null;
  color: FolderColor;
  emoji: string | null;
  order: number;
  createdAt: number;
}

export interface Doc extends SyncMeta {
  id: string;
  /** Document name shown in the library (renameable). */
  name: string;
  title: string;
  composer: string;
  keywords: string[];
  folderId: string | null;
  order: number;
  /** Key of the original PDF bytes in the `files` store (shared by duplicates). */
  fileId: string;
  size: number;
  pageCount: number;
  favorite: boolean;
  createdAt: number;
  lastOpenedAt: number | null;
  lastPage: number;
}

export type InkTool = 'pen' | 'highlighter';
export type InkColor = 'red' | 'yellow' | 'blue' | 'green';

export interface Stroke {
  id: string;
  tool: InkTool;
  color: InkColor;
  /** Base width in PDF points. */
  size: number;
  /** Flat [x, y, pressure, …] in PDF points (page viewport at scale 1, rotation applied). */
  pts: number[];
  /** True when pressure came from a real stylus (otherwise pressure is simulated). */
  pressure: boolean;
}

/** Annotation layer of one page, kept apart from the original PDF. */
export interface PageInk extends SyncMeta {
  /** `${docId}:${page}` */
  id: string;
  docId: string;
  page: number;
  strokes: Stroke[];
  /** Ids of strokes erased since the last sync, so a merge never brings them back. */
  removed: string[];
}

export type PracticeItem =
  | { id: string; kind: 'exercise'; title: string; docId: string | null; pageFrom: number | null; pageTo: number | null }
  | { id: string; kind: 'recovery'; minutes: number };

export interface PracticeSession extends SyncMeta {
  id: string;
  title: string;
  items: PracticeItem[];
  createdAt: number;
}

export interface PracticeLog extends SyncMeta {
  id: string;
  sessionId: string;
  title: string;
  startedAt: number;
  endedAt: number;
  studyMs: number;
  recoveryMs: number;
  exercisesCompleted: number;
  exercisesTotal: number;
  recoveriesCompleted: number;
  recoveriesTotal: number;
}

export type ViewMode = 'single' | 'double' | 'split';

export type SyncEntity = 'folders' | 'docs' | 'ink' | 'sessions' | 'logs';
