create or replace function public.create_batch(
  p_name text,
  p_subject text default null,
  p_schedule text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  inst uuid;
  caller_role text;
  new_batch_id uuid;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, caller_role from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;
  if caller_role not in ('admin','teacher') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_name is null or btrim(p_name) = '' then raise exception 'name required' using errcode = '22023'; end if;

  insert into public.batches (institute_id, name, subject, schedule, created_by)
  values (inst, btrim(p_name), nullif(btrim(coalesce(p_subject,'')),''), nullif(btrim(coalesce(p_schedule,'')),''), caller)
  returning id into new_batch_id;

  if caller_role = 'teacher' then
    insert into public.batch_teachers (institute_id, batch_id, teacher_id)
    values (inst, new_batch_id, caller);
  end if;

  return new_batch_id;
end $$;

revoke all on function public.create_batch(text, text, text) from public;
grant execute on function public.create_batch(text, text, text) to authenticated;
