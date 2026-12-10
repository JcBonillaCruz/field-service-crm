-- Paso 10.5b · Hora impresa en el recibo (la que lee el escáner o se escribe a mano), formato HH:MM de 24 horas.
-- La hora en que se anotó el gasto ya existe (created_at / scanned_at).
alter table public.expenses add column if not exists receipt_time text
  check (receipt_time is null or receipt_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
