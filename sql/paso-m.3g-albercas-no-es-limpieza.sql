-- Paso M.3g · "Pool cleaning & maintenance" lleva la palabra "cleaning", y por eso Albercas pedía la revisión de casas al llegar y la
-- revisión final de la encargada, y no dejaba terminar el trabajo. Ahora solo cuenta como Limpieza si su módulo es Limpieza.
-- Se puede correr dos veces.
create or replace function public.company_is_cleaning(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select industry ~* '(clean|limpi|janitor|maid)' and public.company_module(industry) = 'cleaning' from companies where id = p_company), false);
$$;
