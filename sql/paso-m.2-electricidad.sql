-- =====================================================================
-- Paso M.2 · Electricidad: formulario eléctrico (panel, voltaje, seguridad) y los tipos de trabajo que lo abren
-- Se corre después de paso-m.1b y ANTES de subir el código.
-- =====================================================================
alter table public.job_types drop constraint if exists job_types_form_kind_check;
alter table public.job_types add constraint job_types_form_kind_check check (form_kind = any (array['work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater', 'electrical', 'custom']));
alter table public.job_forms drop constraint if exists job_forms_kind_check;
alter table public.job_forms add constraint job_forms_kind_check check (kind = any (array['work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater', 'electrical', 'custom']));
alter table public.jobs drop constraint if exists jobs_form_kind_check;
alter table public.jobs add constraint jobs_form_kind_check check (form_kind is null or form_kind = any (array['work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater', 'electrical', 'custom']));
alter table public.job_form_defs drop constraint if exists job_form_defs_base_check;
alter table public.job_form_defs add constraint job_form_defs_base_check check (base is null or base in ('work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater', 'electrical'));

do $do$ declare d text;
begin
  -- Guardar el formulario eléctrico
  d := pg_get_functiondef('public.tech_save_form(uuid, text, jsonb, text[], uuid, uuid, uuid, boolean, uuid)'::regprocedure);
  if position($q$'water_heater', 'electrical'$q$ in d) = 0 then
    if position($q$'water_heater', 'custom'$q$ in d) = 0 then raise exception 'tech_save_form cambió: revisar'; end if;
    d := replace(d, $q$'water_heater', 'custom'$q$, $q$'water_heater', 'electrical', 'custom'$q$);
    d := replace(d, $q$when 'drain_camera' then 'Drain camera inspection'$q$, $q$when 'drain_camera' then 'Drain camera inspection' when 'electrical' then 'Electrical form'$q$);
    execute d;
  end if;
  -- Las compañías nuevas de electricidad nacen con sus tipos abriendo este formulario
  d := pg_get_functiondef('public.trade_types_sync(uuid)'::regprocedure);
  if d ~ $q$\('electrical','[^']+','[^']+',\d+,'work'$q$ then
    execute regexp_replace(d, $q$\('electrical',('[^']+','[^']+',\d+),'work'$q$, $q$('electrical',\1,'electrical'$q$, 'g');
  end if;
end $do$;
update public.job_types t set form_kind = 'electrical'
  from public.companies c where c.id = t.company_id and public.company_module(c.industry) = 'electrical' and t.form_kind = 'work'
  and t.name in ('Service Call', 'Panel Upgrade', 'Outlet/Switch', 'Lighting', 'EV Charger', 'Generator', 'Rewire', 'Inspection', 'Emergency');
notify pgrst, 'reload schema';
