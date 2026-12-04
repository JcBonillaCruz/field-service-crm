-- Paso 7.1 · Módulo de Limpieza: tipos de servicio con fases y checklists listos.
-- Se crean solos cuando una empresa tiene la industria de limpieza (al registrarse o al cambiarla).
-- No borra ni cambia nada que la empresa ya tenga: solo agrega lo que falta (por nombre).

create or replace function public.cleaning_setup(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  es boolean;
  ph jsonb;
  t record;
  type_id uuid;
  base_kitchen jsonb; base_bath jsonb; base_rooms jsonb; base_final jsonb; deep_extra jsonb; move_extra jsonb; build_extra jsonb; office_list jsonb; arrival jsonb;
begin
  select coalesce(p.language, 'en') = 'es' into es
    from companies c left join profiles p on p.id = c.owner_id where c.id = p_company;
  if es is null then return; end if;

  ph := case when es then '[{"name":"Revisión al llegar","weight":10},{"name":"Limpieza","weight":70},{"name":"Revisión final","weight":20}]'::jsonb
                    else '[{"name":"Arrival check","weight":10},{"name":"Cleaning","weight":70},{"name":"Final quality check","weight":20}]'::jsonb end;

  -- Checklists (el * al inicio no se usa aquí: required=true salvo lo opcional)
  arrival := case when es then '[{"label":"Revisión al llegar: fotos de algo dañado o fuera de lugar","required":true},{"label":"Avisar a la oficina si hay algo raro antes de empezar","required":false}]'::jsonb
    else '[{"label":"Arrival check: photos of anything damaged or out of place","required":true},{"label":"Tell the office if something looks wrong before starting","required":false}]'::jsonb end;
  base_kitchen := case when es then '[{"label":"Cocina: encimeras y salpicadero limpios","required":true},{"label":"Cocina: estufa por encima","required":true},{"label":"Cocina: microondas por dentro y por fuera","required":true},{"label":"Cocina: frentes de gabinetes y electrodomésticos","required":true},{"label":"Cocina: fregadero y llave brillando","required":true}]'::jsonb
    else '[{"label":"Kitchen: counters and backsplash wiped","required":true},{"label":"Kitchen: stovetop cleaned","required":true},{"label":"Kitchen: microwave inside and out","required":true},{"label":"Kitchen: cabinet fronts and appliance fronts","required":true},{"label":"Kitchen: sink and faucet shined","required":true}]'::jsonb end;
  base_bath := case when es then '[{"label":"Baños: espejos sin manchas","required":true},{"label":"Baños: regadera y tina","required":true},{"label":"Baños: inodoro por dentro y por fuera","required":true},{"label":"Baños: lavamanos, llave y gavetas por fuera","required":true},{"label":"Baños: nada quedó mojado","required":true}]'::jsonb
    else '[{"label":"Bathrooms: mirrors spotless","required":true},{"label":"Bathrooms: shower and tub","required":true},{"label":"Bathrooms: toilet inside and out","required":true},{"label":"Bathrooms: sink, faucet and drawer fronts","required":true},{"label":"Bathrooms: nothing left wet","required":true}]'::jsonb end;
  base_rooms := case when es then '[{"label":"Cuartos: sacudir superficies y muebles","required":true},{"label":"Cuartos: camas tendidas","required":false},{"label":"Pisos: barrer","required":true},{"label":"Pisos: aspirar alfombras y tapetes","required":true},{"label":"Pisos: trapear","required":true},{"label":"Sacar la basura y poner bolsa nueva","required":true}]'::jsonb
    else '[{"label":"Rooms: dust surfaces and furniture","required":true},{"label":"Rooms: beds made","required":false},{"label":"Floors: swept","required":true},{"label":"Floors: carpets and rugs vacuumed","required":true},{"label":"Floors: mopped","required":true},{"label":"Trash taken out and new bag","required":true}]'::jsonb end;
  deep_extra := case when es then '[{"label":"Profunda: horno por dentro","required":true},{"label":"Profunda: refrigerador por dentro","required":true},{"label":"Profunda: baseboards","required":true},{"label":"Profunda: puertas, marcos y apagadores","required":true},{"label":"Profunda: persianas y marcos de ventanas","required":true},{"label":"Profunda: ventiladores de techo y lámparas","required":true}]'::jsonb
    else '[{"label":"Deep: inside the oven","required":true},{"label":"Deep: inside the fridge","required":true},{"label":"Deep: baseboards","required":true},{"label":"Deep: doors, frames and light switches","required":true},{"label":"Deep: blinds and window sills","required":true},{"label":"Deep: ceiling fans and light fixtures","required":true}]'::jsonb end;
  move_extra := case when es then '[{"label":"Mudanza: gabinetes y gavetas por dentro","required":true},{"label":"Mudanza: closets vacíos limpios","required":true},{"label":"Mudanza: paredes sin marcas (donde se pueda)","required":false}]'::jsonb
    else '[{"label":"Move: inside cabinets and drawers","required":true},{"label":"Move: empty closets cleaned","required":true},{"label":"Move: wall marks spot-cleaned","required":false}]'::jsonb end;
  build_extra := case when es then '[{"label":"Obra: quitar polvo de construcción de todas las superficies","required":true},{"label":"Obra: quitar calcomanías y etiquetas","required":true},{"label":"Obra: restos de pintura y cemento","required":true},{"label":"Obra: ventanas por dentro","required":true},{"label":"Obra: aspirar ductos y rejillas","required":true}]'::jsonb
    else '[{"label":"Construction: remove dust from every surface","required":true},{"label":"Construction: remove stickers and labels","required":true},{"label":"Construction: paint and grout spots","required":true},{"label":"Construction: windows inside","required":true},{"label":"Construction: vacuum vents and registers","required":true}]'::jsonb end;
  office_list := case when es then '[{"label":"Oficina: escritorios y superficies","required":true},{"label":"Oficina: vaciar botes de basura","required":true},{"label":"Oficina: cocineta y cafetera","required":true},{"label":"Oficina: baños y surtir papel y jabón","required":true},{"label":"Oficina: aspirar y trapear","required":true},{"label":"Oficina: vidrios de la entrada","required":true}]'::jsonb
    else '[{"label":"Office: desks and surfaces","required":true},{"label":"Office: empty trash bins","required":true},{"label":"Office: break room and coffee area","required":true},{"label":"Office: restrooms and restock paper and soap","required":true},{"label":"Office: vacuum and mop","required":true},{"label":"Office: entrance glass","required":true}]'::jsonb end;
  base_final := case when es then '[{"label":"Revisión final de la encargada: todo el checklist completo","required":true},{"label":"Fotos de cómo quedó","required":true},{"label":"Puertas y ventanas cerradas, luces apagadas","required":true}]'::jsonb
    else '[{"label":"Lead final check: whole checklist done","required":true},{"label":"After photos taken","required":true},{"label":"Doors and windows locked, lights off","required":true}]'::jsonb end;

  for t in
    select * from (values
      (1, 'regular',   case when es then 'Limpieza regular' else 'Regular cleaning' end, '#14a39a', 150),
      (2, 'deep',      case when es then 'Limpieza profunda (Deep)' else 'Deep cleaning' end, '#0f766e', 300),
      (3, 'office',    case when es then 'Limpieza de oficina' else 'Office cleaning' end, '#2f6db0', 180),
      (4, 'move_in',   'Move-in', '#6d4bb8', 300),
      (5, 'move_out',  'Move-out', '#8b5cf6', 300),
      (6, 'post',      'Post-construction', '#c25a26', 420),
      (7, 'new',       'New construction', '#e8713a', 420),
      (8, 'turnover',  case when es then 'Airbnb / cambio de huésped' else 'Airbnb / turnover' end, '#0ea5e9', 120)
    ) as v(pos, k, name, color, dur)
  loop
    select id into type_id from job_types where company_id = p_company and lower(name) = lower(t.name) limit 1;
    if type_id is null then
      insert into job_types (company_id, name, color, default_duration_min, form_kind, position, is_active, phases)
      values (p_company, t.name, t.color, t.dur, 'work', 100 + t.pos, true, ph)
      returning id into type_id;
    end if;
    if not exists (select 1 from job_checklist_templates where company_id = p_company and job_type_id = type_id) then
      insert into job_checklist_templates (company_id, name, job_type_id, items)
      values (p_company, t.name, type_id,
        arrival
        || case when t.k = 'office' then office_list else base_kitchen || base_bath || base_rooms end
        || case when t.k in ('deep','move_in','move_out','post','new') then deep_extra else '[]'::jsonb end
        || case when t.k in ('move_in','move_out') then move_extra else '[]'::jsonb end
        || case when t.k in ('post','new') then build_extra else '[]'::jsonb end
        || base_final);
    end if;
    type_id := null;
  end loop;
end $$;

revoke all on function public.cleaning_setup(uuid) from public, anon, authenticated;

create or replace function public.trg_cleaning_setup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.industry ~* '(clean|limpi|janitor|maid)'
     and (tg_op = 'INSERT' or coalesce(old.industry, '') is distinct from new.industry) then
    begin perform public.cleaning_setup(new.id); exception when others then raise warning 'cleaning_setup: %', sqlerrm; end;
  end if;
  return new;
end $$;

drop trigger if exists companies_cleaning_setup on public.companies;
create trigger companies_cleaning_setup after insert or update of industry on public.companies
  for each row execute function public.trg_cleaning_setup();

-- Empresas de limpieza que ya existen
do $$ declare c record; begin
  for c in select id from companies where industry ~* '(clean|limpi|janitor|maid)' loop perform public.cleaning_setup(c.id); end loop;
end $$;

-- Paso 7.1 · Si un trabajo nace sin checklist (plan recurrente, cotización convertida…) y su tipo tiene
-- un checklist ligado, se le copia al terminar la transacción. Si ya trae checklist, no se toca.
create or replace function public.trg_job_type_checklist()
returns trigger language plpgsql security definer set search_path = public as $$
declare items jsonb;
begin
  if new.job_type_id is null then return null; end if;
  if exists (select 1 from job_checklist where job_id = new.id) then return null; end if;
  select x.items into items from job_checklist_templates x where x.company_id = new.company_id and x.job_type_id = new.job_type_id limit 1;
  if items is null or jsonb_array_length(items) = 0 then return null; end if;
  insert into job_checklist (company_id, job_id, position, label, is_required)
  select new.company_id, new.id, (e.ord - 1)::int, e.val->>'label', coalesce((e.val->>'required')::boolean, true)
  from jsonb_array_elements(items) with ordinality as e(val, ord)
  where coalesce(trim(e.val->>'label'), '') <> '';
  return null;
exception when others then
  raise warning 'job_type_checklist: %', sqlerrm;
  return null;
end $$;

drop trigger if exists jobs_type_checklist on public.jobs;
create constraint trigger jobs_type_checklist after insert on public.jobs
  deferrable initially deferred for each row execute function public.trg_job_type_checklist();
