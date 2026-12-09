-- Classico cloud schema (Supabase / PostgreSQL).
-- Run once in the Supabase SQL editor (Dashboard → SQL → New query → paste → Run).
--
-- One table holds every synced record (folders, documents, annotation pages, practice sessions,
-- practice history). Each row belongs to one user and is protected by row-level security.
-- PDFs live in the private storage bucket "pdfs" under <user id>/<file id>.pdf.

create sequence if not exists public.classico_seq;

create table if not exists public.classico_records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  entity     text        not null check (entity in ('folders', 'docs', 'ink', 'sessions', 'logs')),
  id         text        not null,
  data       jsonb       not null,
  rev        bigint      not null default 1,
  deleted    boolean     not null default false,
  seq        bigint      not null default nextval('public.classico_seq'),
  updated_at timestamptz not null default now(),
  primary key (user_id, entity, id)
);
create index if not exists classico_records_seq on public.classico_records (user_id, seq);

alter table public.classico_records enable row level security;

drop policy if exists "own records" on public.classico_records;
create policy "own records" on public.classico_records
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Optimistic concurrency: a write succeeds only if it is based on the current server revision.
-- Otherwise the current row is returned and the client resolves the conflict (never a blind overwrite).
create or replace function public.classico_push(p_entity text, p_id text, p_data jsonb, p_base_rev bigint, p_deleted boolean)
returns table (ok boolean, rev bigint, data jsonb, deleted boolean)
language plpgsql security invoker as $$
#variable_conflict use_column
declare
  cur public.classico_records%rowtype;
begin
  select * into cur from public.classico_records r
    where r.user_id = auth.uid() and r.entity = p_entity and r.id = p_id
    for update;
  if not found then
    insert into public.classico_records (entity, id, data, rev, deleted)
      values (p_entity, p_id, p_data, 1, p_deleted);
    return query select true, 1::bigint, p_data, p_deleted;
  elsif cur.rev = p_base_rev then
    update public.classico_records r
      set data = p_data, rev = cur.rev + 1, deleted = p_deleted,
          seq = nextval('public.classico_seq'), updated_at = now()
      where r.user_id = auth.uid() and r.entity = p_entity and r.id = p_id;
    return query select true, cur.rev + 1, p_data, p_deleted;
  else
    return query select false, cur.rev, cur.data, cur.deleted;
  end if;
end;
$$;

grant execute on function public.classico_push(text, text, jsonb, bigint, boolean) to authenticated;

-- Private bucket for the original PDFs.
insert into storage.buckets (id, name, public)
  values ('pdfs', 'pdfs', false)
  on conflict (id) do nothing;

drop policy if exists "classico read own pdfs" on storage.objects;
drop policy if exists "classico write own pdfs" on storage.objects;
drop policy if exists "classico update own pdfs" on storage.objects;
drop policy if exists "classico delete own pdfs" on storage.objects;
create policy "classico read own pdfs" on storage.objects for select
  using (bucket_id = 'pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "classico write own pdfs" on storage.objects for insert
  with check (bucket_id = 'pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "classico update own pdfs" on storage.objects for update
  using (bucket_id = 'pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "classico delete own pdfs" on storage.objects for delete
  using (bucket_id = 'pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
