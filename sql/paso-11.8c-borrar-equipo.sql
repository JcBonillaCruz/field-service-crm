-- Paso 11.8c · Borrar un equipo desde el trabajo: la oficina/dueño siempre; el técnico solo el que él agregó
create or replace function public.tech_delete_equipment(p_job uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare j jobs; e customer_equipment;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  select * into e from customer_equipment where id = p_id and company_id = j.company_id;
  if e.id is null or e.address_id is distinct from j.address_id then raise exception 'NOT_FOUND'; end if;
  if not (public.job_can_manage(j.company_id) or e.created_by = auth.uid()) then
    raise exception 'NO_ACCESS' using hint = 'Only the office can delete equipment someone else added.';
  end if;
  delete from customer_equipment where id = p_id;
  perform public.job_log(p_job, null, 'updated', 'Equipment deleted', concat_ws(' · ', e.brand, e.model, 'S/N ' || e.serial));
end $$;
revoke all on function public.tech_delete_equipment(uuid, uuid) from public, anon;
grant execute on function public.tech_delete_equipment(uuid, uuid) to authenticated;
