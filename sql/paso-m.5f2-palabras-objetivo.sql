-- =====================================================================
-- Paso M.5f2 · Palabras objetivo en la auditoría en vivo.
--  1. seo_exams.opts: {targets: hasta 5 palabras, owner: entrar a la ficha como dueño (solo mirar), scan: hacer escaneos nuevos del mapa}.
--  2. seo_exam_open recibe esas opciones; seo_exam_begin se las da a Claude; la pantalla recuerda las últimas palabras del cliente.
--  3. Cada auditoría guarda cómo salió cada palabra, para compararla con la siguiente.
-- Se corre DESPUÉS de paso-m.5f-auditoria-en-vivo.sql y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
alter table public.seo_exams add column if not exists opts jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'seo_exams_opts_ok') then
    alter table public.seo_exams add constraint seo_exams_opts_ok check (jsonb_typeof(opts) = 'object' and pg_column_size(opts) < 4000);
  end if;
end $$;

drop function if exists public.seo_exam_open(uuid, text[]);
create or replace function public.seo_exam_open(p_client uuid, p_areas text[], p_opts jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); v_id uuid; a text[]; o jsonb; w jsonb;
begin
  if c.status = 'ended' then raise exception 'NOT_ACTIVE'; end if;
  select array_agg(x) into a from unnest(array['gbp', 'web', 'map', 'rivals', 'cites', 'ai']) x where x = any (p_areas);
  if a is null or jsonb_typeof(coalesce(p_opts, '{}'::jsonb)) is distinct from 'object' then raise exception 'BAD_DATA'; end if;
  select coalesce(jsonb_agg(q.k order by q.n), '[]'::jsonb) into w from (
    select k, min(n) n from (select lower(regexp_replace(btrim(v), '\s+', ' ', 'g')) k, n from jsonb_array_elements_text(case when jsonb_typeof(p_opts -> 'targets') = 'array' then p_opts -> 'targets' else '[]'::jsonb end) with ordinality x(v, n)) y
    where length(k) between 2 and 80 group by k order by min(n) limit 5) q;
  o := jsonb_build_object('targets', w, 'owner', coalesce(p_opts -> 'owner', 'false'::jsonb) = 'true'::jsonb, 'scan', coalesce(p_opts -> 'scan', 'false'::jsonb) = 'true'::jsonb);
  insert into seo_exams (company_id, client_id, areas, opts, by_user, by_name) values (c.company_id, c.id, a, o, auth.uid(), job_actor_name())
    on conflict (client_id) where status = 'open' do update set areas = excluded.areas, opts = excluded.opts, by_user = excluded.by_user, by_name = excluded.by_name, started_at = now(), seen_at = null
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.seo_exam_open(uuid, text[], jsonb) from public, anon;
grant execute on function public.seo_exam_open(uuid, text[], jsonb) to authenticated;

do $$ declare v text; w text; begin
  -- Lo que recibe Claude
  v := pg_get_functiondef('public.seo_exam_begin(uuid)'::regprocedure);
  if position('''opts''' in v) = 0 then
    w := replace(v, $a$'areas', e.areas,$a$, $a$'areas', e.areas, 'opts', e.opts,$a$); if w = v then raise exception 'seo_exam_begin changed'; end if; execute w;
  end if;
  -- La pantalla: últimas palabras escogidas y las que ya se han escaneado
  v := pg_get_functiondef('public.seo_exam_home(uuid)'::regprocedure);
  if position('''targets''' in v) = 0 then
    w := replace(v, $a$'site', (select max(started_at)$a$, $a$'targets', coalesce((select e.opts -> 'targets' from seo_exams e where e.client_id = c.id and jsonb_typeof(e.opts -> 'targets') = 'array' and e.opts -> 'targets' <> '[]'::jsonb order by e.started_at desc limit 1), '[]'::jsonb),
        'known', coalesce((select jsonb_agg(q.k order by q.n desc, q.k) from (select k, count(*) n from seo_scans where client_id = c.id and d >= seo_today(p_company) - 60 group by k order by count(*) desc, k limit 12) q), '[]'::jsonb),
        'site', (select max(started_at)$a$); if w = v then raise exception 'seo_exam_home changed'; end if; execute w;
  end if;
  -- El resultado: cómo salió cada palabra en las anteriores
  v := pg_get_functiondef('public.seo_exam_get(uuid)'::regprocedure);
  if position('''targets''' in v) = 0 then
    w := replace(v, $a$'goal', q.goal, 'scores',$a$, $a$'goal', q.goal, 'targets', (select jsonb_agg(jsonb_build_object('k', z ->> 'k', 'rank', z -> 'rank')) from jsonb_array_elements(case when jsonb_typeof(q.data -> 'targets') = 'array' then q.data -> 'targets' else '[]'::jsonb end) z), 'scores',$a$); if w = v then raise exception 'seo_exam_get changed'; end if; execute w;
  end if;
end $$;
notify pgrst, 'reload schema';
