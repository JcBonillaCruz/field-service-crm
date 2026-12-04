-- Paso 8.1c: el Display Name que escoges es el que se guarda (antes la base lo armaba sola y lo ignoraba).
-- Ya aplicado en producción y beta. Los nombres actuales se conservan.
alter table public.customers alter column display_name drop expression;

-- Si un cliente llega sin Display Name (importar, crear rápido, conector), se arma como antes
create or replace function public.customers_default_display_name()
 returns trigger language plpgsql set search_path to 'public'
as $$
begin
  if new.display_name is null or btrim(new.display_name) = '' then
    new.display_name := coalesce(nullif(btrim(new.company_name), ''), btrim(coalesce(new.first_name, '') || ' ' || coalesce(new.last_name, '')));
  end if;
  return new;
end;
$$;
drop trigger if exists customers_default_display_name on public.customers;
create trigger customers_default_display_name before insert or update on public.customers
  for each row execute function public.customers_default_display_name();

-- save_customer_extras vuelve a guardar display_name (ver paso-8.1-apodo-cliente.sql para el resto)
