-- =====================================================================
-- Paso V.4 (25 dic 2026) · Actualización en vivo ligera
-- Antes: cada aparato pedía "postgres_changes" y la base leía el registro de cambios ~10 veces por segundo todo el día.
-- Ahora: cuando algo cambia, un trigger manda UN aviso pequeño (solo ids, sin datos) a la compañía por canal privado.
-- Se puede correr dos veces sin problema.
-- =====================================================================

create or replace function public.bp_live() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb; o jsonb; co text; msg jsonb; k text; seen text; topic_before text;
begin
  -- Nunca debe impedir que se guarde algo: cualquier falla aquí se ignora
  begin
    r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
    if tg_op = 'UPDATE' then
      o := to_jsonb(old);
      if o = r then return null; end if;
    end if;
    -- alert_seen no tiene compañía: va al canal de esa persona
    co := case when tg_table_name = 'alert_seen' then 'us:' || (r->>'user_id') else 'co:' || (r->>'company_id') end;
    if co is null then return null; end if;

    msg := jsonb_strip_nulls(jsonb_build_object(
      't', tg_table_name, 'o', tg_op,
      'j', case when tg_table_name = 'jobs' then r->>'id' else r->>'job_id' end,
      'p', r->>'project_id', 'u', r->>'user_id'));
    if tg_table_name = 'job_visits' and tg_op = 'UPDATE'
       and r->>'customer_reply' = 'reschedule' and o->>'customer_reply' is distinct from 'reschedule' then
      msg := msg || '{"r": true}'::jsonb;
    end if;

    -- El mismo aviso una sola vez por operación (ej. guardar 40 renglones = 1 aviso)
    k := md5(co || msg::text);
    seen := coalesce(current_setting('bp.live', true), '');
    if position(k in seen) > 0 then return null; end if;
    if length(seen) < 1650 then
      perform set_config('bp.live', seen || k, true);
    else
      -- más de 50 avisos distintos en una operación: uno general por tabla
      msg := jsonb_build_object('t', tg_table_name);
      k := md5(co || msg::text);
      if position(k in seen) > 0 then return null; end if;
      perform set_config('bp.live', seen || k, true);
    end if;

    topic_before := current_setting('realtime.topic', true);
    perform realtime.send(msg, 'c', co, true);
    perform set_config('realtime.topic', coalesce(topic_before, ''), true);
  exception when others then
    null;
  end;
  return null;
end $$;
revoke all on function public.bp_live() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['sales_docs','sales_payments','sales_activity','jobs','job_visits','job_visit_techs','job_phases','job_photos',
    'job_reports','job_file_comments','job_forms','job_messages','job_notices','alert_seen','team_time_off','leads',
    'tech_last_location','tech_time_entries','city_permits','job_alerts','inventory_alerts'] loop
    execute format('drop trigger if exists bp_live on public.%I', t);
    execute format('create trigger bp_live after insert or update or delete on public.%I for each row execute function public.bp_live()', t);
  end loop;
end $$;

-- Quién puede escuchar: solo miembros activos de esa compañía, y cada persona su propio canal. Nadie puede mandar avisos desde la app.
create or replace function public.bp_live_can(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_topic like 'co:%' then exists (
      select 1 from public.company_members m
      where m.company_id::text = substr(p_topic, 4) and m.user_id = (select auth.uid()) and m.is_active)
    when p_topic like 'us:%' then substr(p_topic, 4) = (select auth.uid())::text
    else false end;
$$;
revoke all on function public.bp_live_can(text) from public, anon;
grant execute on function public.bp_live_can(text) to authenticated;

drop policy if exists bp_live_read on realtime.messages;
create policy bp_live_read on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select public.bp_live_can((select realtime.topic()))));
