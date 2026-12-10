-- =====================================================================
-- Paso C.11d — Reloj con almuerzo y descanso (todos los módulos)
-- * Nuevos registros de tiempo: kind 'lunch' (almuerzo) y 'break' (descanso).
-- * is_paid: se guarda al empezar la pausa. Almuerzo según Ajustes de trabajos
--   (job_settings.lunch_paid, por defecto NO se paga). Descanso siempre pagado.
-- * Al empezar la pausa se cierra el traslado / tiempo en sitio abierto; al volver
--   se reabre en el mismo trabajo (si sigue en curso). Así el almuerzo no se cuenta
--   como tiempo del trabajo ni de la etapa (C.11c) ni del costo del trabajo.
-- * Marcar salida, "En camino" o "Empezar" cierran la pausa abierta.
-- Correr después de paso-c.11c.
-- =====================================================================

alter table public.job_settings add column if not exists lunch_paid boolean not null default false;

alter table public.tech_time_entries add column if not exists is_paid boolean;
alter table public.tech_time_entries add column if not exists resume_kind text;
alter table public.tech_time_entries add column if not exists resume_visit_id uuid references public.job_visits(id) on delete set null;
alter table public.tech_time_entries add column if not exists resume_job_id uuid references public.jobs(id) on delete set null;
alter table public.tech_time_entries drop constraint if exists tech_time_entries_kind_check;
alter table public.tech_time_entries add constraint tech_time_entries_kind_check
  check (kind in ('shift', 'travel', 'on_site', 'lunch', 'break'));

-- Un solo trabajo abierto (traslado o en sitio) y una sola pausa abierta por persona
drop index if exists public.tech_time_one_open_job;
create unique index if not exists tech_time_one_open_job on public.tech_time_entries (company_id, user_id)
  where kind in ('travel', 'on_site') and ended_at is null;
create unique index if not exists tech_time_one_open_pause on public.tech_time_entries (company_id, user_id)
  where kind in ('lunch', 'break') and ended_at is null;

-- is_paid automático + cerrar la pausa si empieza un traslado / trabajo
create or replace function public.tech_time_pause_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind in ('lunch', 'break') then
    if new.is_paid is null then
      new.is_paid := case when new.kind = 'break' then true
        else coalesce((select s.lunch_paid from job_settings s where s.company_id = new.company_id), false) end;
    end if;
  elsif new.kind in ('travel', 'on_site') and new.ended_at is null then
    update tech_time_entries set ended_at = now(), resume_kind = null
      where company_id = new.company_id and user_id = new.user_id and kind in ('lunch', 'break') and ended_at is null;
  end if;
  return new;
end $$;
drop trigger if exists tech_time_pause_guard on public.tech_time_entries;
create trigger tech_time_pause_guard before insert on public.tech_time_entries
  for each row execute function public.tech_time_pause_guard();

-- Empezar / terminar almuerzo o descanso (desde Mis trabajos)
create or replace function public.tech_pause(p_company uuid, p_action text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; w tech_time_entries; p tech_time_entries; v_status text;
begin
  if public.inv_role(p_company) is null then raise exception 'NO_ACCESS'; end if;

  if p_action in ('lunch', 'break') then
    if not exists (select 1 from tech_time_entries where company_id = p_company and user_id = auth.uid() and kind = 'shift' and ended_at is null) then
      raise exception 'NO_SHIFT' using hint = 'Clock in first.';
    end if;
    select id into v_id from tech_time_entries where company_id = p_company and user_id = auth.uid() and kind in ('lunch', 'break') and ended_at is null;
    if v_id is not null then return v_id; end if;
    -- Lo que estaba haciendo se cierra y se recuerda para seguirlo al volver
    select * into w from tech_time_entries where company_id = p_company and user_id = auth.uid() and kind in ('travel', 'on_site') and ended_at is null;
    if w.id is not null then update tech_time_entries set ended_at = now() where id = w.id; end if;
    insert into tech_time_entries (company_id, user_id, kind, resume_job_id, resume_visit_id, resume_kind)
    values (p_company, auth.uid(), p_action, w.job_id, w.visit_id, w.kind)
    returning id into v_id;
    return v_id;

  elsif p_action = 'end' then
    select * into p from tech_time_entries where company_id = p_company and user_id = auth.uid() and kind in ('lunch', 'break') and ended_at is null for update;
    if p.id is null then return null; end if;
    update tech_time_entries set ended_at = now() where id = p.id;
    if p.resume_kind is not null and p.resume_visit_id is not null
       and not exists (select 1 from tech_time_entries where company_id = p_company and user_id = auth.uid() and kind in ('travel', 'on_site') and ended_at is null) then
      select status into v_status from job_visits where id = p.resume_visit_id;
      if (p.resume_kind = 'on_site' and v_status = 'in_progress') or (p.resume_kind = 'travel' and v_status = 'on_my_way') then
        insert into tech_time_entries (company_id, user_id, kind, job_id, visit_id)
        values (p_company, auth.uid(), p.resume_kind, p.resume_job_id, p.resume_visit_id);
      end if;
    end if;
    return p.id;
  end if;
  raise exception 'BAD_ACTION';
end $$;
grant execute on function public.tech_pause(uuid, text) to authenticated;

-- Marcar salida también cierra la pausa abierta
create or replace function public.tech_clock(p_company uuid, p_action text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid;
begin
  if public.inv_role(p_company) is null then raise exception 'NO_ACCESS'; end if;
  if p_action = 'in' then
    select id into v_id from tech_time_entries where company_id = p_company and user_id = auth.uid() and kind = 'shift' and ended_at is null;
    if v_id is not null then return v_id; end if;
    insert into tech_time_entries (company_id, user_id, kind, start_lat, start_lng)
    values (p_company, auth.uid(), 'shift', p_lat, p_lng) returning id into v_id;
    return v_id;
  elsif p_action = 'out' then
    if exists (select 1 from tech_time_entries where company_id = p_company and user_id = auth.uid() and kind = 'on_site' and ended_at is null) then
      raise exception 'ON_SITE_OPEN' using hint = 'Finish or pause your current job before clocking out.';
    end if;
    if exists (select 1 from tech_time_entries e join job_visits v on v.id = e.resume_visit_id
               where e.company_id = p_company and e.user_id = auth.uid() and e.kind in ('lunch', 'break') and e.ended_at is null
                 and e.resume_kind = 'on_site' and v.status = 'in_progress') then
      raise exception 'ON_SITE_OPEN' using hint = 'Finish or pause your current job before clocking out.';
    end if;
    update tech_time_entries set ended_at = now(), end_lat = p_lat, end_lng = p_lng
      where company_id = p_company and user_id = auth.uid() and kind in ('travel', 'lunch', 'break') and ended_at is null;
    update tech_time_entries set ended_at = now(), end_lat = p_lat, end_lng = p_lng
      where company_id = p_company and user_id = auth.uid() and kind = 'shift' and ended_at is null
      returning id into v_id;
    return v_id;
  end if;
  raise exception 'BAD_ACTION';
end $function$;

-- La oficina puede agregar a mano un almuerzo o descanso
do $$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.time_entry_save(uuid, uuid, uuid, text, timestamptz, timestamptz, text, uuid)'::regprocedure);
  v_def := replace(v_def, $q$p_kind not in ('shift', 'travel', 'on_site')$q$, $q$p_kind not in ('shift', 'travel', 'on_site', 'lunch', 'break')$q$);
  v_def := replace(v_def, $q$case when p_kind = 'shift' then null else p_job end$q$, $q$case when p_kind in ('shift', 'lunch', 'break') then null else p_job end$q$);
  execute v_def;
end $$;

-- La hoja de horas devuelve si la pausa se paga
drop function if exists public.timesheet_entries(uuid, timestamptz, timestamptz, uuid);
create function public.timesheet_entries(p_company uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_user uuid DEFAULT NULL::uuid)
 returns table(id uuid, user_id uuid, kind text, started_at timestamp with time zone, ended_at timestamp with time zone, job_id uuid, job_number text, customer_name text, visit_no integer, note text, is_manual boolean, edited_by_name text, edited_at timestamp with time zone, fix_reason text, orig_started_at timestamp with time zone, orig_ended_at timestamp with time zone, is_paid boolean)
 language plpgsql stable security definer set search_path to 'public' as $function$
declare v_user uuid := p_user;
begin
  if public.inv_role(p_company) is null then raise exception 'NO_ACCESS'; end if;
  if not public.job_can_manage(p_company) then v_user := auth.uid(); end if;
  return query
    select e.id, e.user_id, e.kind, e.started_at, e.ended_at, e.job_id, j.number, j.customer_name, v.visit_no, e.note,
           e.is_manual, e.edited_by_name, e.edited_at, lastfix.reason, firstfix.old_started_at, firstfix.old_ended_at, e.is_paid
    from tech_time_entries e
    left join jobs j on j.id = e.job_id
    left join job_visits v on v.id = e.visit_id
    left join lateral (select l.reason from tech_time_log l where l.entry_id = e.id order by l.created_at desc limit 1) lastfix on true
    left join lateral (select l.old_started_at, l.old_ended_at from tech_time_log l
                       where l.entry_id = e.id and l.action = 'edit' order by l.created_at limit 1) firstfix on true
    where e.company_id = p_company and (v_user is null or e.user_id = v_user)
      and e.started_at < p_to and coalesce(e.ended_at, now()) > p_from
    order by e.started_at;
end $function$;
grant execute on function public.timesheet_entries(uuid, timestamptz, timestamptz, uuid) to authenticated;
