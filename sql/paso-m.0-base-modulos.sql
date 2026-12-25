-- =====================================================================
-- Paso M.0 · Base de los módulos nuevos (Plomería, Electricidad, Pool, Jardinería) + M.1 Plomería
--  1. company_module(): el mismo cálculo que moduleOf() de la app (industria → módulo).
--  2. Tipos de trabajo de fábrica por módulo y por rama. La rama solo decide cuáles vienen encendidos.
--     Nada de HVAC en otro oficio: al ser Plomería/Electricidad/Pool/Jardinería se apagan (no se borran)
--     los tipos de HVAC y de Limpieza. HVAC, Limpieza, Construcción y Restauración quedan EXACTAMENTE igual.
--  3. Formularios por tipo de trabajo: además de 'work' y 'tune_up', los de plomería
--     ('plumbing', 'drain_camera', 'water_heater').
--  4. Número de trabajo editable: job_set_number() cambia el número de UN trabajo (sin repetir).
-- Se corre en la base BETA. En producción se corre ANTES de subir el código.
-- =====================================================================

-- ---------- 1. Industria → módulo (igual que src/lib/admin-data.ts moduleOf) ----------
create or replace function public.company_module(p_industry text)
returns text language sql immutable as $$
  select case
    when coalesce(p_industry, '') ~* '(construct|remodel|paint|cabinet|roof|floor|contractor|handyman)' then 'construction'
    when coalesce(p_industry, '') ~* '(\mpool|alberca|piscina)' then 'pool'
    when coalesce(p_industry, '') ~* '(clean|limpi|janitor|maid|wash)' then 'cleaning'
    when coalesce(p_industry, '') ~* '(restor|water damage|flood|mold|fire|smoke)' then 'restoration'
    when coalesce(p_industry, '') ~* '(plumb|plomer)' then 'plumbing'
    when coalesce(p_industry, '') ~* 'electric' then 'electrical'
    when coalesce(p_industry, '') ~* '(landscap|lawn|tree|irrigat|jardin)' then 'landscaping'
    when coalesce(p_industry, '') ~* '(hvac|\mair\M|heat|cool)' then 'hvac'
    else 'general' end
$$;

-- ---------- 3. Formularios nuevos permitidos ----------
alter table job_types drop constraint if exists job_types_form_kind_check;
alter table job_types add constraint job_types_form_kind_check
  check (form_kind = any (array['work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater']));
alter table job_forms drop constraint if exists job_forms_kind_check;
alter table job_forms add constraint job_forms_kind_check
  check (kind = any (array['work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater']));

-- ---------- 2. Tipos de fábrica de los oficios nuevos ----------
-- Cada renglón: nombre, color, minutos, formulario, posición y las ramas (expresión regular) donde viene encendido.
-- '.' = encendido en todas las ramas del módulo.
create or replace function public.trade_types_sync(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ind text; v_mod text; t record; v_id uuid; v_on boolean; v_names text[];
  clean_names text[] := array['regular cleaning','limpieza regular','deep cleaning','limpieza profunda (deep)','office cleaning','limpieza de oficina',
    'move-in','move-out','post-construction','new construction','airbnb / turnover','airbnb / cambio de huésped'];
  hvac_names text[] := array['service call','repair','installation','maintenance','hvac tune-up','estimate'];
begin
  select industry into v_ind from companies where id = p_company;
  v_mod := public.company_module(v_ind);
  if v_mod not in ('plumbing', 'electrical', 'pool', 'landscaping') then return; end if;

  create temp table if not exists _trade_types (m text, n text, c text, d int, f text, p int, b text) on commit drop;
  delete from _trade_types where n is not null; -- 25 dic: sin WHERE, Supabase (safeupdate) lo bloquea cuando lo llama la app
  insert into _trade_types values
    -- Plomería (M.1): cada tipo abre su formulario
    ('plumbing','Service Call','#2563eb',60,'plumbing',0,'.'),
    ('plumbing','Drain Cleaning','#0891b2',90,'drain_camera',1,'.'),
    ('plumbing','Leak Repair','#e11d48',120,'plumbing',2,'.'),
    ('plumbing','Water Heater','#f59e0b',180,'water_heater',3,'.'),
    ('plumbing','Repipe','#7c3aed',480,'work',4,'.'),
    ('plumbing','Sewer Line','#0f766e',240,'drain_camera',5,'.'),
    ('plumbing','Fixture Install','#64748b',120,'work',6,'.'),
    ('plumbing','Emergency','#dc2626',120,'plumbing',7,'.'),
    -- Electricidad (sus formularios llegan en M.2; por ahora el formulario de trabajo)
    ('electrical','Service Call','#2563eb',60,'work',0,'.'),
    ('electrical','Panel Upgrade','#7c3aed',480,'work',1,'.'),
    ('electrical','Outlet/Switch','#0891b2',60,'work',2,'.'),
    ('electrical','Lighting','#f59e0b',120,'work',3,'.'),
    ('electrical','EV Charger','#16a34a',240,'work',4,'.'),
    ('electrical','Generator','#64748b',240,'work',5,'.'),
    ('electrical','Rewire','#c2410c',480,'work',6,'.'),
    ('electrical','Inspection','#0f766e',60,'work',7,'.'),
    ('electrical','Emergency','#dc2626',120,'work',8,'.'),
    -- Pool (M.3 trae rutas y químicos)
    ('pool','Weekly Service','#0891b2',45,'work',0,'clean|mainten'),
    ('pool','Bi-weekly Service','#0ea5e9',45,'work',1,'clean|mainten'),
    ('pool','Green-to-Clean','#16a34a',180,'work',2,'.'),
    ('pool','Opening/Closing','#7c3aed',120,'work',3,'.'),
    ('pool','Equipment Repair','#e11d48',120,'work',4,'repair'),
    ('pool','Filter Clean','#f59e0b',60,'work',5,'.'),
    ('pool','Leak Detection','#64748b',120,'work',6,'repair'),
    -- Jardinería: césped, árboles, paisajismo y riego (todas las ramas, la rama enciende las suyas)
    ('landscaping','Mowing','#16a34a',45,'work',0,'lawn|^landscaping$'),
    ('landscaping','Edging & Blowing','#22c55e',30,'work',1,'lawn'),
    ('landscaping','Fertilization','#65a30d',45,'work',2,'lawn'),
    ('landscaping','Aeration','#84cc16',60,'work',3,'lawn'),
    ('landscaping','Leaf Cleanup','#ca8a04',90,'work',4,'lawn|^landscaping$'),
    ('landscaping','Tree Removal','#a16207',480,'work',5,'tree'),
    ('landscaping','Trimming/Pruning','#15803d',240,'work',6,'tree|^landscaping$'),
    ('landscaping','Stump Grinding','#78350f',120,'work',7,'tree'),
    ('landscaping','Emergency/Storm','#dc2626',240,'work',8,'tree'),
    ('landscaping','Landscape Install','#7c3aed',480,'work',9,'^landscaping$'),
    ('landscaping','Mulch & Beds','#92400e',180,'work',10,'^landscaping$'),
    ('landscaping','Sod','#4d7c0f',240,'work',11,'^landscaping$'),
    ('landscaping','Hardscape','#64748b',480,'work',12,'^landscaping$'),
    ('landscaping','Sprinkler Repair','#0891b2',90,'work',13,'irrigat'),
    ('landscaping','Irrigation Install','#2563eb',480,'work',14,'irrigat'),
    ('landscaping','Backflow Test','#0ea5e9',60,'work',15,'irrigat'),
    ('landscaping','Winterize','#475569',60,'work',16,'irrigat'),
    ('landscaping','Estimate','#64748b',60,'work',17,'.');

  select array_agg(lower(n)) into v_names from _trade_types where m = v_mod;
  -- Lo de otros oficios se apaga (no se borra; los trabajos viejos conservan su tipo)
  update job_types set is_active = false
    where company_id = p_company and is_active
      and (lower(name) = any(hvac_names) or lower(name) = any(clean_names)
           or lower(name) in (select lower(x.n) from _trade_types x where x.m <> v_mod)) -- tipos de fábrica de otro oficio
      and not (lower(name) = any(v_names));
  for t in select * from _trade_types where m = v_mod order by p loop
    v_on := t.b = '.' or coalesce(v_ind, '') ~* t.b;
    select id into v_id from job_types where company_id = p_company and lower(name) = lower(t.n) limit 1;
    if v_id is null then
      insert into job_types (company_id, name, color, default_duration_min, form_kind, position, is_active)
      values (p_company, t.n, t.c, t.d, t.f, 200 + t.p, v_on);
    else
      update job_types set is_active = v_on, form_kind = t.f where id = v_id;
    end if;
    v_id := null;
  end loop;
end $$;
revoke all on function public.trade_types_sync(uuid) from public, anon, authenticated;

-- El sincronizador de siempre: Limpieza y HVAC/Construcción/Restauración igual que antes; los oficios nuevos van a lo suyo
create or replace function public.industry_types_sync(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ind text; v_clean boolean; v_was_trade int := 0;
  clean_names text[] := array['regular cleaning','limpieza regular','deep cleaning','limpieza profunda (deep)','office cleaning','limpieza de oficina',
    'move-in','move-out','post-construction','new construction','airbnb / turnover','airbnb / cambio de huésped'];
  hvac_names text[] := array['service call','repair','installation','maintenance','hvac tune-up','estimate'];
begin
  select industry into v_ind from companies where id = p_company;
  -- Paso M.0: Plomería, Electricidad, Pool y Jardinería tienen sus propios tipos
  if public.company_module(v_ind) in ('plumbing', 'electrical', 'pool', 'landscaping') then
    perform public.trade_types_sync(p_company);
    return;
  end if;
  -- Si antes era Plomería/Electricidad/Pool/Jardinería: se apagan los tipos de fábrica de ese oficio (posición 200+)
  -- y los tipos de HVAC vuelven a su formulario normal. Las compañías que nunca fueron de esos oficios no cambian nada.
  update job_types set is_active = false where company_id = p_company and is_active and position >= 200
    and not (lower(name) = any(hvac_names)) and not (lower(name) = any(clean_names));
  get diagnostics v_was_trade = row_count;
  update job_types set form_kind = case when lower(name) = 'hvac tune-up' then 'tune_up' else 'work' end
    where company_id = p_company and form_kind in ('plumbing', 'drain_camera', 'water_heater');
  v_clean := coalesce(v_ind, '') ~* '(clean|limpi|janitor|maid)';
  if v_clean then
    perform public.cleaning_setup(p_company);
    update job_types set is_active = true where company_id = p_company and lower(name) = any(clean_names) and not is_active;
    update job_types set is_active = false where company_id = p_company and lower(name) = any(hvac_names) and is_active;
  else
    update job_types set is_active = false where company_id = p_company and lower(name) = any(clean_names) and is_active;
    update job_types set is_active = true where company_id = p_company and lower(name) = any(hvac_names) and not is_active;
    if v_was_trade > 0 or not exists (select 1 from job_types where company_id = p_company and is_active) then
      insert into job_types (company_id, name, color, default_duration_min, form_kind, position)
      select p_company, v.n, v.c, v.d, v.f, v.p from (values ('Service Call','#2563eb',60,'work',0),('Repair','#e11d48',120,'work',1),
        ('Installation','#7c3aed',480,'work',2),('Maintenance','#0f766e',90,'work',3),('HVAC Tune-Up','#f59e0b',90,'tune_up',4),('Estimate','#64748b',60,'work',5)) v(n,c,d,f,p)
      where not exists (select 1 from job_types t where t.company_id = p_company and lower(t.name) = lower(v.n));
    end if;
  end if;
end $$;
revoke all on function public.industry_types_sync(uuid) from public, anon, authenticated;

-- Al preparar Trabajos por primera vez: los oficios nuevos nunca reciben los tipos de HVAC
create or replace function public.job_ensure_setup(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare ind text;
begin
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
end $$;

-- Guardar formularios: acepta los de plomería y anota en la historia el nombre correcto
create or replace function public.tech_save_form(p_job uuid, p_kind text, p_data jsonb, p_alerts text[] default '{}'::text[], p_visit uuid default null::uuid,
  p_equipment uuid default null::uuid, p_form uuid default null::uuid, p_submit boolean default false)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare j jobs; v_id uuid := p_form; v_was_submitted boolean; v_title text;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  if p_kind not in ('work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater') then raise exception 'BAD_KIND'; end if;
  v_title := case p_kind when 'tune_up' then 'Tune-Up form' when 'plumbing' then 'Plumbing form' when 'drain_camera' then 'Drain camera inspection'
    when 'water_heater' then 'Water heater form' else 'Work form' end;
  if v_id is null then
    insert into job_forms (company_id, job_id, visit_id, equipment_id, kind, data, alerts, submitted_by, submitted_by_name, submitted_at)
    values (j.company_id, p_job, p_visit, p_equipment, p_kind, coalesce(p_data, '{}'::jsonb), coalesce(p_alerts, '{}'),
            auth.uid(), public.job_actor_name(), case when p_submit then now() end)
    returning id into v_id;
    v_was_submitted := false;
  else
    select submitted_at is not null into v_was_submitted from job_forms where id = v_id and job_id = p_job;
    if v_was_submitted is null then raise exception 'NOT_FOUND'; end if;
    update job_forms set data = coalesce(p_data, data), alerts = coalesce(p_alerts, alerts), equipment_id = coalesce(p_equipment, equipment_id),
      visit_id = coalesce(p_visit, visit_id), submitted_by = auth.uid(), submitted_by_name = public.job_actor_name(),
      submitted_at = case when p_submit then coalesce(submitted_at, now()) else submitted_at end, updated_at = now()
    where id = v_id;
  end if;
  if p_submit and not v_was_submitted then
    perform public.job_log(p_job, p_visit, 'form_saved', v_title || ' submitted',
      case when cardinality(coalesce(p_alerts, '{}')) > 0 then cardinality(p_alerts) || ' alert(s)' end);
    if cardinality(coalesce(p_alerts, '{}')) > 0 then
      insert into job_alerts (company_id, job_id, kind, title, body)
      values (j.company_id, p_job, 'tune_up_alerts', 'Repairs recommended: ' || j.number || ' · ' || j.customer_name,
              array_to_string(p_alerts, ', '));
    end if;
  end if;
  return v_id;
end $$;

-- ---------- 4. Cambiar el número de UN trabajo (engranaje en el detalle) ----------
-- Solo dueño, gerente u oficina. Nunca se repite un número dentro de la compañía. Queda en la historia del trabajo.
create or replace function public.job_set_number(p_job uuid, p_number text)
returns text language plpgsql security definer set search_path = public as $$
declare j jobs; v_num text := upper(btrim(coalesce(p_number, '')));
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(j.company_id) then raise exception 'NO_ACCESS'; end if;
  if v_num !~ '^[A-Z0-9][A-Z0-9_-]{0,23}$' then raise exception 'BAD_NUMBER'; end if;
  if v_num = j.number then return v_num; end if;
  if exists (select 1 from jobs where company_id = j.company_id and number = v_num and id <> p_job) then raise exception 'NUMBER_TAKEN'; end if;
  update jobs set number = v_num, updated_at = now() where id = p_job;
  perform public.job_log(p_job, null, 'updated', 'Job number changed', j.number || ' → ' || v_num);
  return v_num;
end $$;
revoke all on function public.job_set_number(uuid, text) from public, anon;
grant execute on function public.job_set_number(uuid, text) to authenticated;

-- Numeración de la compañía (prefijo + siguiente número). El siguiente número nunca baja de uno que ya se usó.
create or replace function public.job_set_numbering(p_company uuid, p_prefix text, p_next int)
returns void language plpgsql security definer set search_path = public as $$
declare v_prefix text := upper(btrim(coalesce(p_prefix, '')));
begin
  if not public.job_can_manage(p_company) then raise exception 'NO_ACCESS'; end if;
  if v_prefix !~ '^[A-Z0-9][A-Z0-9_-]{0,7}$' then raise exception 'BAD_NUMBER'; end if;
  if p_next is null or p_next < 1 or p_next > 99999999 then raise exception 'BAD_NUMBER'; end if;
  perform public.job_ensure_setup(p_company);
  update job_settings set job_prefix = v_prefix, job_next = p_next, updated_at = now() where company_id = p_company;
end $$;
revoke all on function public.job_set_numbering(uuid, text, int) from public, anon;
grant execute on function public.job_set_numbering(uuid, text, int) to authenticated;

-- ---------- Ponerse al día ----------
-- Solo compañías de los oficios nuevos que todavía NO tienen trabajos (las que ya trabajan conservan sus tipos;
-- pueden cambiarlos en Configuración de Trabajos). HVAC, Limpieza, Construcción y Restauración no se tocan.
do $$ declare c record; begin
  for c in select co.id from companies co
    where public.company_module(co.industry) in ('plumbing', 'electrical', 'pool', 'landscaping')
      and not exists (select 1 from jobs j where j.company_id = co.id)
  loop perform public.trade_types_sync(c.id); end loop;
end $$;
