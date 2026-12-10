-- =====================================================================
-- Paso 10.4b · Plan único con extras, promociones, facturación y anuncios con estilo propio
-- Aplicado en brightpro-beta (5 dic 2026). Correr en producción ANTES de unir beta → main (después de paso-10.4).
-- =====================================================================

-- 1) Anuncios: colores, ícono, imagen y "sale cada día aunque lo cierren"
alter table public.platform_notices
  add column if not exists bg_color text,
  add column if not exists text_color text,
  add column if not exists accent_color text,
  add column if not exists icon text,
  add column if not exists image_url text,
  add column if not exists repeat_daily boolean not null default false;

-- Cerrar un anuncio diario guarda la hora; al día siguiente vuelve a salir
drop policy if exists pnd_own_update on public.platform_notice_dismissals;
create policy pnd_own_update on public.platform_notice_dismissals for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Imágenes de los anuncios (solo las sube el servidor; se leen públicas)
insert into storage.buckets (id, name, public) values ('platform-media', 'platform-media', true) on conflict (id) do nothing;

-- 2) Plan único: precios de extras y oferta de fundador (sin precio = no se muestra)
alter table public.platform_settings
  add column if not exists extra_user_price numeric not null default 5,
  add column if not exists extra_company_price numeric not null default 15,
  add column if not exists included_users int not null default 5,
  add column if not exists founder_price numeric,
  add column if not exists founder_limit int not null default 50;

-- 3) Por empresa: extras comprados, regalos del super admin, precio especial y nota de la promoción
alter table public.company_billing
  add column if not exists extra_users int not null default 0,
  add column if not exists gift_users int not null default 0,
  add column if not exists custom_monthly numeric,
  add column if not exists promo_note text,
  add column if not exists billing_name text,
  add column if not exists billing_address text;

-- 4) El cobro de Stripe deja el acceso hasta el fin del periodo pagado (primer cobro, renovación, cambio de plan)
create or replace function public.billing_extend_stripe(p_company uuid, p_until timestamptz, p_amount numeric, p_plan text, p_invoice text, p_note text, p_months int default null)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare cur timestamptz; nxt timestamptz;
begin
  select access_until into cur from company_billing where company_id = p_company for update;
  if cur is null then raise exception 'no billing row'; end if;
  if p_invoice is not null and exists (select 1 from billing_payments where stripe_invoice_id = p_invoice) then return cur; end if;
  nxt := greatest(cur, p_until);
  update company_billing set access_until = nxt, plan = coalesce(p_plan, plan), suspended = false, suspended_reason = null,
    last_charge_error = null, updated_at = now() where company_id = p_company;
  if coalesce(p_amount, 0) > 0 then
    insert into billing_payments (company_id, amount, months, plan, method, note, period_from, period_to, recorded_by, stripe_invoice_id)
    values (p_company, p_amount, coalesce(p_months, 1), p_plan, 'Card (automatic)', p_note, cur, nxt, 'Stripe', p_invoice);
  end if;
  return nxt;
end $$;
drop function if exists public.billing_extend_stripe(uuid, int, numeric, text, text, text);
revoke all on function public.billing_extend_stripe(uuid, timestamptz, numeric, text, text, text, int) from public, anon, authenticated;

-- 5) Usuarios con app de una empresa (miembros activos), para el límite suave del plan
create or replace function public.company_seats(p_company uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from company_members where company_id = p_company and is_active = true and bp_member(p_company);
$$;
