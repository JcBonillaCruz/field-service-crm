-- Paso C.11a · Fecha de entrega prometida del proyecto (se compara con el plan de etapas y con hoy)
alter table public.construction_projects add column if not exists due_date date;
update public.construction_projects set due_date = end_date where due_date is null and end_date is not null;
