-- =====================================================================
-- Paso N.6 · Compañía extra: siempre 14 días de prueba y luego $10 al mes (con sus propios 5 usuarios).
-- Antes heredaba la fecha de la primera: con un plan anual salía gratis casi todo el año.
-- Va después de n.4 y ANTES del código. Solo agrega; no cambia el acceso de las compañías que ya existen.
-- =====================================================================
alter table public.company_billing add column if not exists extra_company boolean not null default false; -- su suscripción se contrató a precio de compañía extra
alter table public.platform_settings alter column extra_company_price set default 10;
update public.platform_settings set extra_company_price = 10 where extra_company_price = 15;

-- Con qué condiciones nace una compañía nueva de este dueño:
--  first = la primera (prueba) · extra = ya paga otra (prueba y luego el precio de extra)
--  same  = su otra compañía está en prueba o vencida: comparte esa fecha (si no, bastaría crear otra para no pagar nunca)
--  free  = tiene cortesía
create or replace function public.new_company_terms_for(p_owner uuid, p_skip uuid default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare s platform_settings; v_prev timestamptz; v_kind text; v_until timestamptz;
begin
  select * into s from platform_settings where id = 1;
  v_until := bp_midnight(coalesce(s.trial_days, 14));
  select case when bool_or(b.plan::text = 'courtesy' and not coalesce(b.founder, false)) then 'free'
              when bool_or(b.plan::text in ('monthly','quarterly','semiannual','annual') and (coalesce(b.auto_renew, false) or b.access_until > now()) and not coalesce(b.suspended, false)) then 'extra'
              else 'same' end, max(b.access_until)
    into v_kind, v_prev
    from company_billing b join companies c on c.id = b.company_id
   where c.owner_id = p_owner and c.id is distinct from p_skip;
  if v_prev is null then v_kind := 'first'; end if;
  if v_kind in ('free', 'same') then v_until := v_prev; end if;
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
