-- Paso 6.27 · Anuncios de BrightPro: tipo, dónde salen, contador, botón con enlace, video y envío agrupado
-- Ya aplicado en brightpro-beta (2 dic 2026). Correr en producción ANTES de unir beta → main.
alter table public.platform_notices
  add column if not exists kind text not null default 'notice' check (kind in ('notice','soon','offer','update')),
  add column if not exists placement text not null default 'top' check (placement in ('top','corner','popup')),
  add column if not exists countdown boolean not null default false,
  add column if not exists cta_label text,
  add column if not exists cta_url text,
  add column if not exists video_url text,
  add column if not exists batch_id uuid;
create index if not exists platform_notices_batch_idx on public.platform_notices(batch_id);
