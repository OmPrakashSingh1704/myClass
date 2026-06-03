create or replace function public.create_exam(
  p_template_id uuid, p_batch_id uuid, p_name text, p_exam_date date
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  caller uuid := auth.uid();
  inst uuid; crole text; tinst uuid; binst uuid; new_exam uuid;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, crole from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;
  if p_name is null or btrim(p_name) = '' then raise exception 'name required' using errcode = '22023'; end if;

  select institute_id into tinst from public.marksheet_templates where id = p_template_id;
  if tinst is null or tinst <> inst then raise exception 'template not in your institute' using errcode = '42501'; end if;
  select institute_id into binst from public.batches where id = p_batch_id;
  if binst is null or binst <> inst then raise exception 'batch not in your institute' using errcode = '42501'; end if;
  if crole <> 'admin'
     and not exists (select 1 from public.batch_teachers bt where bt.batch_id = p_batch_id and bt.teacher_id = caller) then
    raise exception 'you do not own this batch' using errcode = '42501';
  end if;

  insert into public.exams (institute_id, template_id, batch_id, name, exam_date, created_by)
  values (inst, p_template_id, p_batch_id, btrim(p_name), p_exam_date, caller)
  returning id into new_exam;

  insert into public.exam_subjects (institute_id, exam_id, name, max_marks, pass_marks, position)
  select inst, new_exam, name, max_marks, pass_marks, position
  from public.template_subjects where template_id = p_template_id order by position;

  return new_exam;
end $$;

revoke all on function public.create_exam(uuid, uuid, text, date) from public;
grant execute on function public.create_exam(uuid, uuid, text, date) to authenticated;
