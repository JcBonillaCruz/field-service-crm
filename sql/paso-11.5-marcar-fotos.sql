-- =====================================================================
-- Paso 11.5 · Marcar fotos del trabajo (todos los módulos)
-- YA APLICADO en brightpro-beta (5 dic 2026). Se guarda aquí para pasarlo a producción.
--  · job_photos guarda la versión marcada (otra imagen) y las marcas como dibujo (jsonb) para cambiarlas después.
--  · La foto original nunca se toca.
-- =====================================================================
alter table public.job_photos
  add column if not exists marked_path text,
  add column if not exists marks jsonb,
  add column if not exists marked_at timestamptz,
  add column if not exists marked_by_name text;

-- Guardar o quitar las marcas (p_path null = quitar). Devuelve la marcada anterior para borrarla del almacenamiento.
CREATE OR REPLACE FUNCTION public.job_file_mark(p_id uuid, p_path text, p_marks jsonb DEFAULT NULL::jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f job_photos; j jobs; v_old text;
begin
  select * into f from job_photos where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into j from jobs where id = f.job_id;
  if not public.job_can_see(f.job_id) then raise exception 'NO_ACCESS' using hint = 'Only the people on this job can mark its photos.'; end if;
  if j.status::text = 'cancelled' then raise exception 'JOB_CANCELLED' using hint = 'This job was cancelled.'; end if;
  if f.file_type <> 'image' then raise exception 'BAD_TYPE' using hint = 'Only photos can be marked.'; end if;
  if p_path is not null and (p_path not like j.company_id::text || '/' || j.id::text || '/%' or p_path like '%..%' or p_path = f.path) then
    raise exception 'BAD_STEP' using hint = 'That file does not belong to this job.';
  end if;
  if p_marks is not null and (jsonb_typeof(p_marks) <> 'array' or length(p_marks::text) > 300000) then
    raise exception 'BAD_STEP' using hint = 'Too many marks on this photo.';
  end if;
  v_old := f.marked_path;
  update job_photos set
    marked_path = p_path,
    marks = case when p_path is null then null else p_marks end,
    marked_at = case when p_path is null then null else now() end,
    marked_by_name = case when p_path is null then null else public.job_actor_name() end
  where id = p_id;
  perform public.job_log(f.job_id, null, 'file_edited',
    case when p_path is null then 'Photo marks removed' else 'Photo marked' end, f.kind);
  return case when v_old is distinct from p_path then v_old end;
end $function$;
grant execute on function public.job_file_mark(uuid, text, jsonb) to authenticated;

-- job_files_list ahora trae los campos de las marcas
CREATE OR REPLACE FUNCTION public.job_files_list(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs;
begin
  select * into j from jobs where id = p_job;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_see(p_job) then raise exception 'NO_ACCESS' using hint = 'Only the people on this job can see its files.'; end if;
  return jsonb_build_object(
    'me', auth.uid(),
    'role', public.job_my_role(j.company_id),
    'company_id', j.company_id,
    'phases', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'status', p.status) order by p.position) from job_phases p where p.job_id = p_job), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'kind', f.kind, 'caption', f.caption, 'phase_id', f.phase_id,
        'file_type', f.file_type, 'file_name', f.file_name, 'bytes', f.bytes, 'uploaded_by', f.uploaded_by, 'uploaded_by_name', f.uploaded_by_name, 'created_at', f.created_at,
        'width', f.width, 'height', f.height, 'marked_path', f.marked_path, 'marks', f.marks, 'marked_at', f.marked_at, 'marked_by_name', f.marked_by_name) order by f.created_at)
      from job_photos f where f.job_id = p_job), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'phase_id', r.phase_id, 'body', r.body, 'author_id', r.author_id, 'author_name', r.author_name,
        'created_at', r.created_at, 'updated_at', r.updated_at) order by r.created_at)
      from job_reports r where r.job_id = p_job), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'target_type', c.target_type, 'target_id', c.target_id, 'body', c.body,
        'author_id', c.author_id, 'author_name', c.author_name, 'created_at', c.created_at) order by c.created_at)
      from job_file_comments c where c.job_id = p_job), '[]'::jsonb));
end $function$;
