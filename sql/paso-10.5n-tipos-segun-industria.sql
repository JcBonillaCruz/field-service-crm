-- Paso 10.5n · Cada compañía ve los tipos de trabajo de SU giro: limpieza = limpieza, HVAC = HVAC.
-- Al crear la compañía o al cambiarle el tipo de negocio: se encienden los tipos de su giro y se apagan (no se borran)
-- los del otro giro. Los tipos que la compañía creó a mano no se tocan.
create or replace function public.industry_types_sync(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ind text; v_clean boolean;
  clean_names text[] := array['regular cleaning','limpieza regular','deep cleaning','limpieza profunda (deep)','office cleaning','limpieza de oficina',
    'move-in','move-out','post-construction','new construction','airbnb / turnover','airbnb / cambio de huésped'];
  hvac_names text[] := array['service call','repair','installation','maintenance','hvac tune-up','estimate'];
begin
  select industry into v_ind from companies where id = p_company;
  v_clean := coalesce(v_ind, '') ~* '(clean|limpi|janitor|maid)';
  if v_clean then
    perform public.cleaning_setup(p_company);
    update job_types set is_active = true where company_id = p_company and lower(name) = any(clean_names) and not is_active;
    update job_types set is_active = false where company_id = p_company and lower(name) = any(hvac_names) and is_active;
  else
    update job_types set is_active = false where company_id = p_company and lower(name) = any(clean_names) and is_active;
    update job_types set is_active = true where company_id = p_company and lower(name) = any(hvac_names) and not is_active;
    if not exists (select 1 from job_types where company_id = p_company and is_active) then
      insert into job_types (company_id, name, color, default_duration_min, form_kind, position)
      select p_company, v.n, v.c, v.d, v.f, v.p from (values ('Service Call','#2563eb',60,'work',0),('Repair','#e11d48',120,'work',1),
        ('Installation','#7c3aed',480,'work',2),('Maintenance','#0f766e',90,'work',3),('HVAC Tune-Up','#f59e0b',90,'tune_up',4),('Estimate','#64748b',60,'work',5)) v(n,c,d,f,p)
      where not exists (select 1 from job_types t where t.company_id = p_company and lower(t.name) = lower(v.n));
    end if;
  end if;
end $$;
revoke all on function public.industry_types_sync(uuid) from public, anon, authenticated;

create or replace function public.trg_cleaning_setup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or coalesce(old.industry, '') is distinct from coalesce(new.industry, '') then
    begin perform public.industry_types_sync(new.id); exception when others then raise warning 'industry_types_sync: %', sqlerrm; end;
  end if;
  return new;
end $$;

-- Ponerse al día: todas las compañías que ya existen
do $$ declare c record; begin
  for c in select id from companies loop perform public.industry_types_sync(c.id); end loop;
end $$;
