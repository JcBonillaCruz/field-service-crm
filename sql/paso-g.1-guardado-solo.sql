-- =====================================================================
-- Paso G.1 · Cotizaciones y facturas que se guardan solas mientras se hacen (todos los módulos).
-- form_drafts: lo que va escrito, aparte de sales_docs: no gasta número, no usa cupones y no sale en reportes ni saldos.
-- Cada quien ve los suyos; dueño y gerente ven todos (las de por etapas pueden traer costos internos).
-- Se corre ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.form_drafts (
  id uuid primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  user_name text,
  kind text not null check (kind in ('quote', 'invoice', 'staged')),
  doc_id uuid references public.sales_docs(id) on delete cascade, -- vacío = documento nuevo; si no, cambios sin guardar de ese documento
  title text check (char_length(title) <= 200),
  total numeric(14,2) not null default 0,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 1000000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists form_drafts_company_idx on public.form_drafts (company_id, updated_at desc);
create index if not exists form_drafts_user_idx on public.form_drafts (user_id);
create index if not exists form_drafts_doc_idx on public.form_drafts (doc_id) where doc_id is not null;
alter table public.form_drafts enable row level security;
drop policy if exists form_drafts_mine on public.form_drafts;
create policy form_drafts_mine on public.form_drafts for all to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]) or (user_id = (select auth.uid()) and company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[])))
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]) or (user_id = (select auth.uid()) and company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[])));
revoke all on public.form_drafts from anon, authenticated;
grant select, insert, update, delete on public.form_drafts to authenticated;
create or replace function public.trg_form_draft() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.company_id := old.company_id; new.user_id := old.user_id; new.user_name := old.user_name; new.kind := old.kind; new.doc_id := old.doc_id; new.created_at := old.created_at;
  else
    new.user_id := auth.uid(); new.user_name := public.job_actor_name();
    if new.doc_id is not null and not exists (select 1 from sales_docs where id = new.doc_id and company_id = new.company_id) then raise exception 'NO_ACCESS'; end if;
  end if;
  return new;
end $$;
revoke all on function public.trg_form_draft() from public, anon, authenticated;
drop trigger if exists form_drafts_before on public.form_drafts;
create trigger form_drafts_before before insert or update on public.form_drafts for each row execute function public.trg_form_draft();
notify pgrst, 'reload schema';
