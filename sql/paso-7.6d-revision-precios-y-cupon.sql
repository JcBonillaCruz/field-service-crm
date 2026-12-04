-- Paso 7.6d · Revisión de la casa: cupón en la revisión y "pelo de mascotas" deja de ser extra (va incluido en toda limpieza)
alter table public.cleaning_walkthroughs add column if not exists coupon_code text;

-- Quita "Pet hair / Pelo de mascotas" de los extras guardados (generales y de cada servicio)
create or replace function pg_temp.drop_pet(a jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(coalesce(a, '[]'::jsonb)) e
  where not ((e->>'name') ~* '^(pet hair|pelo de mascotas?)$')
$$;
update public.cleaning_prices cp set data = (
  select jsonb_set(
    case when cp.data ? 'extras' then jsonb_set(cp.data, '{extras}', pg_temp.drop_pet(cp.data->'extras')) else cp.data end,
    '{rates}',
    coalesce((select jsonb_object_agg(k, case when v ? 'extras' then jsonb_set(v, '{extras}', pg_temp.drop_pet(v->'extras')) else v end)
              from jsonb_each(coalesce(cp.data->'rates', '{}'::jsonb)) as r(k, v)), '{}'::jsonb))
)
where cp.data::text ~* 'pet hair|pelo de mascota';
