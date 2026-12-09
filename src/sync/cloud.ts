/**
 * Supabase adapter (PostgreSQL + Auth + Storage). Configured at build time with
 * VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, or in Settings → Cloud account.
 * The anon key is a public key: data is protected by row-level security (supabase/schema.sql).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SyncEntity } from '@/lib/types';

export interface RemoteRow { entity: SyncEntity; id: string; data: Record<string, unknown>; rev: number; deleted: boolean; seq: number }
export type PushResult = { ok: true; rev: number } | { ok: false; rev: number; data: Record<string, unknown>; deleted: boolean };

export interface CloudAdapter {
  userId(): string | null;
  push(entity: SyncEntity, id: string, data: Record<string, unknown>, baseRev: number, deleted: boolean): Promise<PushResult>;
  pull(sinceSeq: number): Promise<{ rows: RemoteRow[]; maxSeq: number }>;
  uploadFile(fileId: string, blob: Blob): Promise<void>;
  downloadFile(fileId: string): Promise<Blob>;
}

const CONF_KEY = 'classico.cloud';

export interface CloudConfig { url: string; anonKey: string }

export function cloudConfig(): CloudConfig | null {
  const env = { url: import.meta.env.VITE_SUPABASE_URL as string | undefined, anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined };
  if (env.url && env.anonKey) return { url: env.url, anonKey: env.anonKey };
  try {
    const saved = JSON.parse(localStorage.getItem(CONF_KEY) ?? 'null') as CloudConfig | null;
    return saved?.url && saved.anonKey ? saved : null;
  } catch {
    return null;
  }
}
export const cloudConfigFromEnv = () => !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

export function saveCloudConfig(c: CloudConfig | null) {
  if (c) localStorage.setItem(CONF_KEY, JSON.stringify(c)); else localStorage.removeItem(CONF_KEY);
  client = null;
}

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient | null {
  const c = cloudConfig();
  if (!c) return null;
  client ??= createClient(c.url, c.anonKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'classico.auth' } });
  return client;
}

const PAGE = 500;

export function supabaseAdapter(sb: SupabaseClient, uid: string): CloudAdapter {
  const path = (fileId: string) => `${uid}/${fileId}.pdf`;
  return {
    userId: () => uid,
    async push(entity, id, data, baseRev, deleted) {
      const { data: rows, error } = await sb.rpc('classico_push', { p_entity: entity, p_id: id, p_data: data, p_base_rev: baseRev, p_deleted: deleted });
      if (error) throw error;
      const r = (Array.isArray(rows) ? rows[0] : rows) as { ok: boolean; rev: number; data: Record<string, unknown>; deleted: boolean };
      return r.ok ? { ok: true, rev: Number(r.rev) } : { ok: false, rev: Number(r.rev), data: r.data, deleted: r.deleted };
    },
    async pull(sinceSeq) {
      const rows: RemoteRow[] = [];
      let from = sinceSeq;
      for (;;) {
        const { data, error } = await sb.from('classico_records').select('entity,id,data,rev,deleted,seq').gt('seq', from).order('seq').limit(PAGE);
        if (error) throw error;
        const page = (data ?? []).map((r) => ({ ...r, rev: Number(r.rev), seq: Number(r.seq) })) as RemoteRow[];
        rows.push(...page);
        if (page.length < PAGE) break;
        from = page[page.length - 1].seq;
      }
      return { rows, maxSeq: rows.length ? Math.max(sinceSeq, ...rows.map((r) => r.seq)) : sinceSeq };
    },
    async uploadFile(fileId, blob) {
      const { error } = await sb.storage.from('pdfs').upload(path(fileId), blob, { upsert: true, contentType: 'application/pdf' });
      if (error) throw error;
    },
    async downloadFile(fileId) {
      const { data, error } = await sb.storage.from('pdfs').download(path(fileId));
      if (error || !data) throw error ?? new Error('download failed');
      return data;
    },
  };
}
