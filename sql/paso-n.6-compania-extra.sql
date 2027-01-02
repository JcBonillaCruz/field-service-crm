-- =====================================================================
-- Paso N.6 a N.8 · Compañía extra: $10 al mes desde que se crea, sin prueba (con sus propios 5 usuarios).
-- Antes heredaba la fecha de la primera: con un plan anual salía gratis casi todo el año.
-- Va después de n.4 y ANTES del código. Solo agrega; no cambia el acceso de las compañías que ya existen.
-- =====================================================================
alter table public.company_billing add column if not exists extra_company boolean not null default false; -- su suscripción se contrató a precio de compañía extra
alter table public.platform_settings alter column extra_company_price set default 10;
update public.platform_settings set extra_company_price = 10 where extra_company_price = 15;

-- Paso N.7: la extra se puede cobrar a la tarjeta de la principal (esta columna dice cuál)
alter table public.company_billing add column if not exists paid_by uuid; -- sin llave foránea a propósito: dos relaciones con companies harían ambiguas las consultas
create index if not exists company_billing_paid_by on public.company_billing (paid_by) where paid_by is not null;

-- Con qué condiciones nace una compañía nueva de este dueño:
--  first = la primera (prueba) · extra = ya paga otra (sin prueba: paga el precio de extra al crearla)
--  same  = su otra compañía está en prueba o vencida: comparte esa fecha (si no, bastaría crear otra para no pagar nunca)
--  free  = tiene cortesía
create or replace function public.new_company_terms_for(p_owner uuid, p_skip uuid default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare s platform_settings; v_prev timestamptz; v_kind text; v_until timestamptz;
begin
  select * into s from platform_settings where id = 1;
  v_until := bp_midnight(coalesce(s.trial_days, 14));
  select case when bool_or(b.plan::text = 'courtesy' and not coalesce(b.founder, false)) then 'free'
              when bool_or((coalesce(b.auto_renew, false) or (b.plan::text in ('monthly','quarterly','semiannual','annual') and b.access_until > now())) and not coalesce(b.suspended, false)) then 'extra'
              else 'same' end, max(b.access_until)
    into v_kind, v_prev
    from company_billing b join companies c on c.id = b.company_id
   where c.owner_id = p_owner and c.id is distinct from p_skip;
  if v_prev is null then v_kind := 'first'; end if;
  if v_kind in ('free', 'same') then v_until := v_prev; end if;
  if v_kind = 'extra' then v_until := now() + interval '30 minutes'; end if; -- N.8: sin prueba; se paga al crearla (el rato es para terminar sus datos y pagar)
  return jsonb_build_object('kind', v_kind, 'until', v_until, 'days', coalesce(s.trial_days, 14), 'users', coalesce(s.included_users, 5),
    'price', case when v_kind = 'first' then (s.prices->>'monthly')::numeric else s.extra_company_price end);
end $$;
revoke all on function public.new_company_terms_for(uuid, uuid) from public, anon, authenticated;
grant execute on function public.new_company_terms_for(uuid, uuid) to service_role;

-- Lo que se le enseña a la persona antes de crearla (solo lo suyo)
create or replace function public.new_company_terms()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select case when auth.uid() is null then null else new_company_terms_for(auth.uid()) end;
$$;
revoke all on function public.new_company_terms() from public, anon;
grant execute on function public.new_company_terms() to authenticated, service_role;

create or replace function public.company_billing_new()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into company_billing (company_id, plan, access_until)
  values (new.id, 'trial', (new_company_terms_for(new.owner_id, new.id)->>'until')::timestamptz)
  on conflict (company_id) do nothing;
  return new;
end $$;
revoke all on function public.company_billing_new() from public, anon, authenticated;

-- El límite de usuarios también se cuida en la base: nadie pasa de los activos que incluye su plan (+ extras + regalo),
-- ni reactivando a alguien ni aceptando una invitación vieja. No quita a nadie; la cortesía no tiene límite.
create or replace function public.company_seat_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare b company_billing; v_limit int;
begin
  if not coalesce(new.is_active, true) or new.role::text = 'owner' then return new; end if;
  if tg_op = 'UPDATE' and coalesce(old.is_active, true) then return new; end if;
  select * into b from company_billing where company_id = new.company_id for update; -- dos a la vez no se cuelan
  if b.company_id is null or b.plan::text = 'courtesy' then return new; end if;
  select coalesce(included_users, 5) + coalesce(b.extra_users, 0) + coalesce(b.gift_users, 0) into v_limit from platform_settings where id = 1;
  if (select count(*) from company_members m where m.company_id = new.company_id and m.user_id <> new.user_id and coalesce(m.is_active, true)) >= v_limit then
    raise exception 'SEATS_FULL' using hint = 'The plan has no more user spots.';
  end if;
  return new;
end $$;
revoke all on function public.company_seat_guard() from public, anon, authenticated;
drop trigger if exists company_seat_guard on public.company_members;
create trigger company_seat_guard before insert or update of is_active on public.company_members for each row execute function public.company_seat_guard();
