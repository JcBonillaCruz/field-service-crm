-- Paso QR.5 · Historial de versiones descargadas de cada código QR
-- Cada descarga guarda qué llevaba el código (tipo, contenido, directo/editable), formato, tamaño y fecha,
-- para saber qué versión está impresa y poder regresar a una anterior. Correr DESPUÉS de paso-qr.2.
alter table public.qr_codes add column if not exists downloads jsonb not null default '[]'::jsonb;
