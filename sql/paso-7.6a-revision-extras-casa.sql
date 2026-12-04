-- Paso 7.6a · Revisión de la casa: los extras son de toda la casa (ya no por cuarto): [{name, price, qty}]
alter table public.cleaning_walkthroughs add column if not exists house_extras jsonb not null default '[]'::jsonb;
