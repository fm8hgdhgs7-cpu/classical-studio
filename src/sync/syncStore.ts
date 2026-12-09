import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import { db, kvGet, kvSet } from '@/lib/db';
import { onLocalChange } from '@/lib/events';
import { closePdf, openPdf, thumbnail } from '@/lib/pdf';
import { setRemoteFetch, useLibrary } from '@/store/library';
import { usePractice } from '@/features/practice/practiceStore';
import { useInk } from '@/features/annotate/inkStore';
import { cloudConfig, supabase, supabaseAdapter } from './cloud';
import { pendingCount, syncOnce } from './engine';

export type SyncStatus = 'disabled' | 'signedOut' | 'offline' | 'syncing' | 'synced' | 'error';

interface SyncState {
  status: SyncStatus;
  email: string | null;
  lastSyncAt: number | null;
  error: string | null;
  pending: number;
  conflicts: number;
  init: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string) => Promise<{ error: string | null; confirm: boolean }>;
  resetPassword: (email: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  refreshCounts: () => Promise<void>;
}

let session: Session | null = null;
let running = false;
let again = false;
let debounce = 0;

async function makeThumb(fileId: string, blob: Blob) {
  try {
    const pdf = await openPdf(await blob.arrayBuffer());
    const th = await thumbnail(pdf);
    await closePdf(pdf);
    if (th) await (await db()).put('thumbs', { id: fileId, blob: th });
  } catch { /* thumbnail is optional */ }
}

export const useSync = create<SyncState>((set, get) => {
  const adapter = () => {
    const sb = supabase();
    return sb && session ? supabaseAdapter(sb, session.user.id) : null;
  };

  const schedule = (ms = 2500) => {
    clearTimeout(debounce);
    debounce = window.setTimeout(() => void get().syncNow(), ms);
  };

  return {
    status: 'disabled',
    email: null,
    lastSyncAt: null,
    error: null,
    pending: 0,
    conflicts: 0,

    async init() {
      set({ lastSyncAt: (await kvGet<number>('sync.last')) ?? null });
      void get().refreshCounts();
      const sb = supabase();
      if (!sb) { set({ status: 'disabled' }); return; }
      const { data } = await sb.auth.getSession();
      session = data.session;
      set({ email: session?.user.email ?? null, status: session ? (navigator.onLine ? 'synced' : 'offline') : 'signedOut' });
      sb.auth.onAuthStateChange((_e, s) => {
        session = s;
        set({ email: s?.user.email ?? null, status: s ? get().status === 'signedOut' ? 'synced' : get().status : 'signedOut' });
        if (s) schedule(300);
      });
      // A document that only exists in the cloud is fetched when it is opened.
      setRemoteFetch(async (fileId) => {
        const a = adapter();
        if (!a || !navigator.onLine) return null;
        const blob = await a.downloadFile(fileId);
        await (await db()).put('files', { id: fileId, blob, size: blob.size, uploaded: true });
        void makeThumb(fileId, blob);
        return blob;
      });
      onLocalChange(() => { void get().refreshCounts(); if (session) schedule(); });
      window.addEventListener('online', () => schedule(500));
      window.addEventListener('offline', () => { if (session) set({ status: 'offline' }); });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && session) schedule(800); });
      setInterval(() => { if (session) void get().syncNow(); }, 90_000);
      if (session) schedule(500);
    },

    async signIn(email, password) {
      const sb = supabase();
      if (!sb) return 'not configured';
      const { error } = await sb.auth.signInWithPassword({ email, password });
      return error?.message ?? null;
    },
    async signUp(email, password) {
      const sb = supabase();
      if (!sb) return { error: 'not configured', confirm: false };
      const { data, error } = await sb.auth.signUp({ email, password });
      return { error: error?.message ?? null, confirm: !error && !data.session };
    },
    async resetPassword(email) {
      const sb = supabase();
      if (!sb) return 'not configured';
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
      return error?.message ?? null;
    },
    async signOut() {
      // Local data stays on the iPad: signing out only stops synchronisation.
      await supabase()?.auth.signOut();
      session = null;
      set({ status: cloudConfig() ? 'signedOut' : 'disabled', email: null });
    },

    async syncNow() {
      const a = adapter();
      if (!a) return;
      if (!navigator.onLine) { set({ status: 'offline' }); return; }
      if (running) { again = true; return; }
      running = true;
      set({ status: 'syncing', error: null });
      try {
        const r = await syncOnce(a, { onFileDownloaded: makeThumb });
        const t = Date.now();
        await kvSet('sync.last', t);
        set({ status: 'synced', lastSyncAt: t });
        if (r.pulled || r.conflicts || r.downloaded) {
          await useLibrary.getState().reload();
          await usePractice.getState().reload();
          const open = useInk.getState().docId;
          if (open && useInk.getState().undoStack.length === 0) await useInk.getState().load(open);
        }
      } catch (e) {
        console.error('Sync failed', e);
        set({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error)?.message ?? String(e) });
      } finally {
        running = false;
        void get().refreshCounts();
        if (again) { again = false; schedule(1000); }
      }
    },

    async refreshCounts() {
      const d = await db();
      set({ pending: await pendingCount(), conflicts: (await d.count('conflicts')) });
    },
  };
});
