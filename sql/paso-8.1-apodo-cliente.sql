-- Paso 8.1: Apodo / descripción del cliente (ej. "el señor pelón")
-- Solo lo ve el equipo; sirve para reconocer al cliente rápido. Es aditivo: no toca datos.

alter table public.customers add column if not exists nickname text;

create or replace function public.save_customer_extras(p_customer_id uuid, p_extras jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (
    select 1 from customers c
    join company_members m on m.company_id = c.company_id
    where c.id = p_customer_id and m.user_id = auth.uid() and m.is_active
      and m.role::text in ('owner', 'manager', 'office')
  ) then
    raise exception 'not allowed';
  end if;

  update customers set
    -- display_name es columna calculada (nombre/empresa): no se escribe aquí (antes hacía fallar toda la función)
    language = coalesce(nullif(p_extras->>'language', ''), language),
    currency = coalesce(nullif(p_extras->>'currency', ''), currency),
    payment_terms = coalesce(nullif(p_extras->>'payment_terms', ''), payment_terms),
    portal_enabled = coalesce((p_extras->>'portal_enabled')::boolean, portal_enabled),
    billing_attention = case when p_extras ? 'billing_attention' then nullif(trim(p_extras->>'billing_attention'), '') else billing_attention end,
    shipping_attention = case when p_extras ? 'shipping_attention' then nullif(trim(p_extras->>'shipping_attention'), '') else shipping_attention end,
    nickname = case when p_extras ? 'nickname' then nullif(left(trim(p_extras->>'nickname'), 120), '') else nickname end
  where id = p_customer_id;
end;
$function$;
