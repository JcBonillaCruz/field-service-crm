-- Aplicado en BETA el 26 dic 2026; producción pendiente hasta promover (correr después de paso-s.2).
-- Paso S.3 · Aislamiento entre compañías (26 dic 2026)
-- 1) Quien ya no está activo en la compañía deja de ver los trabajos que tuvo asignados
create or replace function public.job_is_assigned(p_job uuid) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from job_visits v
                 join job_visit_techs t on t.visit_id = v.id and t.user_id = auth.uid()
                 join company_members m on m.company_id = v.company_id and m.user_id = t.user_id and m.is_active
                 where v.job_id = p_job);
$function$;

create or replace function public.job_tech_has_site(p_address uuid) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select p_address is not null and exists (
    select 1 from jobs j join job_visits v on v.job_id = j.id
    join job_visit_techs t on t.visit_id = v.id and t.user_id = auth.uid()
    join company_members m on m.company_id = j.company_id and m.user_id = t.user_id and m.is_active
    where j.address_id = p_address);
$function$;

create or replace function public.crew_can_mark(p_visit uuid) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select exists (
    select 1 from public.job_visits v
    where v.id = p_visit and (
      public.job_can_manage(v.company_id)
      or (public.bp_member(v.company_id) and (
        exists (select 1 from public.job_visit_techs t where t.visit_id = v.id and t.user_id = auth.uid() and t.is_lead)
        or exists (select 1 from public.crews c where c.id = v.crew_id and c.lead_id = auth.uid())))
    )
  );
$function$;

create or replace function public.clean_can_final(p_job uuid, p_visit uuid) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from jobs j where j.id = p_job and public.job_can_manage(j.company_id))
      or (p_visit is not null and public.crew_can_mark(p_visit))
      or (p_visit is not null and exists (select 1 from job_visits v where v.id = p_visit and v.job_id = p_job and v.crew_id is null
                                          and public.bp_member(v.company_id)
                                          and exists (select 1 from job_visit_techs t where t.visit_id = v.id and t.user_id = auth.uid())));
$function$;

-- Filas "mías" (horas, avisos, ubicación, herramientas…): además hay que seguir activo en esa compañía
do $$
declare t text;
begin
  foreach t in array array['job_visit_techs','job_notices','tech_time_entries','tech_time_log','tech_locations','tech_last_location','team_time_off',
    'member_work_profiles','inventory_stock','inventory_movements','inventory_locations','inventory_restock_requests','work_tools','work_tool_events',
    'construction_photos','construction_logs','lead_sources','list_views'] loop
    execute format('drop policy if exists bp_solo_activos on public.%I', t);
    execute format('create policy bp_solo_activos on public.%I as restrictive for all to authenticated
      using (company_id = any ((select public.bp_my())::uuid[])) with check (company_id = any ((select public.bp_my())::uuid[]))', t);
  end loop;
end $$;

-- Archivos: borrar "mis" fotos solo si sigo en la compañía; logos de QR solo se listan los de mi compañía (verlos por su enlace sigue igual)
drop policy if exists job_photos_remove_own on storage.objects;
create policy job_photos_remove_own on storage.objects for delete using (
  bucket_id = 'job-photos' and owner_id = (select auth.uid())::text
  and ((storage.foldername(name))[1] = any (((select public.bp_my()))::text[]) or (storage.foldername(name))[2] = any (((select public.bp_my()))::text[])));
drop policy if exists qr_logos_read on storage.objects;
create policy qr_logos_read on storage.objects for select using (
  bucket_id = 'qr-logos' and (storage.foldername(name))[1] = any (((select public.bp_my()))::text[]));

-- 2) Funciones de apoyo: las que solo usa el sistema por dentro ya no se llaman desde afuera
revoke execute on function public.job_next_number(uuid), public.construction_job_types_seed(uuid), public.job_seed_lines(uuid),
  public.quote_sync_status(uuid), public.job_member_name(uuid), public.tool_person_name(uuid) from public, anon, authenticated;

-- …y las que sí llama la app revisan la compañía (auth.uid() nulo = el servidor)
create or replace function public.job_visit_tech_json(p_visit uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', t.user_id,
      'name', coalesce(nullif(p.full_name, ''), 'Technician'),
      'initials', upper(left(coalesce(nullif(split_part(p.full_name, ' ', 1), ''), 'T'), 1) || left(coalesce(nullif(split_part(p.full_name, ' ', 2), ''), ''), 1)),
      'color', coalesce(m.calendar_color, public.job_default_color(t.user_id)),
      'avatar_url', p.avatar_url,
      'is_lead', t.is_lead) order by t.is_lead desc, p.full_name), '[]'::jsonb)
  from job_visit_techs t
  left join profiles p on p.id = t.user_id
  left join company_members m on m.company_id = t.company_id and m.user_id = t.user_id
  where t.visit_id = p_visit
    and (auth.uid() is null or exists (select 1 from company_members me where me.company_id = t.company_id and me.user_id = auth.uid() and me.is_active));
$function$;

create or replace function public.sync_customer_contacts(cid uuid) returns void
language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is not null and not exists (select 1 from public.customers c where c.id = cid and public.bp_member(c.company_id)) then return; end if;
  update public.customers c set
    phone = (
      select case when p.country in ('US', 'CA') then p.number else p.dial_code || ' ' || p.number end
      from public.customer_phones p where p.customer_id = cid
      order by p.is_primary desc, p.position limit 1),
    email = (
      select e.email from public.customer_emails e where e.customer_id = cid
      order by e.is_primary desc, e.position limit 1),
    contact_search = lower(coalesce((
      select string_agg(x, ' ') from (
        select p.digits as x from public.customer_phones p where p.customer_id = cid
        union all
        select regexp_replace(p.dial_code, '\D', '', 'g') || p.digits from public.customer_phones p where p.customer_id = cid
        union all
        select e.email from public.customer_emails e where e.customer_id = cid
      ) t), ''))
  where c.id = cid;
end;
$function$;

create or replace function public.job_ensure_setup(p_company uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare ind text;
begin
  if auth.uid() is not null and not public.bp_member(p_company) then return; end if;
  insert into job_settings (company_id) values (p_company) on conflict (company_id) do nothing;
  select industry into ind from companies where id = p_company;
  if not exists (select 1 from job_types where company_id = p_company) then
    if coalesce(ind, '') ~* '(construct|remodel|paint|cabinet|roof|floor|contractor|handyman)' then
      perform public.construction_job_types_seed(p_company);
    elsif public.company_module(ind) in ('plumbing', 'electrical', 'pool', 'landscaping') then
      perform public.trade_types_sync(p_company);
    else
      insert into job_types (company_id, name, color, default_duration_min, form_kind, position) values
        (p_company, 'Service Call',  '#2563eb', 60,  'work',    0),
        (p_company, 'Repair',        '#e11d48', 120, 'work',    1),
        (p_company, 'Installation',  '#7c3aed', 480, 'work',    2),
        (p_company, 'Maintenance',   '#0f766e', 90,  'work',    3),
        (p_company, 'HVAC Tune-Up',  '#f59e0b', 90,  'tune_up', 4),
        (p_company, 'Estimate',      '#64748b', 60,  'work',    5);
    end if;
  end if;
  if not exists (select 1 from job_tags where company_id = p_company) then
    insert into job_tags (company_id, name, color) values
      (p_company, 'VIP', '#7c3aed'), (p_company, 'Warranty', '#0f766e'), (p_company, 'Urgent', '#e11d48'),
      (p_company, 'Builder', '#2563eb'), (p_company, 'Callback', '#f59e0b');
  end if;
end $function$;

-- 3) Un trabajo no puede apuntar al cliente o dirección de otra compañía
create or replace function public.jobs_same_company() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.customer_id is not null and not exists (select 1 from customers c where c.id = new.customer_id and c.company_id = new.company_id) then raise exception 'BAD_CUSTOMER'; end if;
  if new.address_id is not null and not exists (select 1 from customer_addresses a where a.id = new.address_id and a.company_id = new.company_id) then raise exception 'BAD_ADDRESS'; end if;
  return new;
end $function$;
revoke execute on function public.jobs_same_company() from public, anon, authenticated;
drop trigger if exists jobs_same_company on public.jobs;
create trigger jobs_same_company before insert or update of customer_id, address_id, company_id on public.jobs for each row execute function public.jobs_same_company();
