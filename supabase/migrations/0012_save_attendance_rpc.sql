create or replace function public.save_attendance(
  p_batch_id uuid,
  p_date date,
  p_records jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  inst uuid;
  caller_role text;
  batch_inst uuid;
  v_session_id uuid;
  rec jsonb;
  v_student uuid;
  v_status text;
  v_note text;
  saved int := 0; cleared int := 0;
  skipped jsonb := '[]'::jsonb;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, caller_role from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;

  select institute_id into batch_inst from public.batches where id = p_batch_id;
  if batch_inst is null or batch_inst <> inst then
    raise exception 'batch not in your institute' using errcode = '42501';
  end if;
  if caller_role <> 'admin'
     and not exists (select 1 from public.batch_teachers bt
                     where bt.batch_id = p_batch_id and bt.teacher_id = caller) then
    raise exception 'you do not own this batch' using errcode = '42501';
  end if;

  insert into public.attendance_sessions (institute_id, batch_id, date, taken_by)
  values (inst, p_batch_id, p_date, caller)
  on conflict (batch_id, date) do update set taken_by = excluded.taken_by
  returning id into v_session_id;

  for rec in select value from jsonb_array_elements(coalesce(p_records, '[]'::jsonb)) as t(value)
  loop
    v_student := nullif(rec->>'student_id','')::uuid;
    v_status  := nullif(btrim(rec->>'status'), '');
    v_note    := nullif(btrim(rec->>'note'), '');

    if v_student is null then
      skipped := skipped || jsonb_build_object('student_id', rec->>'student_id', 'reason', 'missing student_id');
      continue;
    end if;
    if not exists (select 1 from public.enrollments e
                   where e.student_id = v_student and e.batch_id = p_batch_id) then
      skipped := skipped || jsonb_build_object('student_id', v_student, 'reason', 'not enrolled in batch');
      continue;
    end if;

    if v_status is null then
      delete from public.attendance_records
        where session_id = v_session_id and student_id = v_student;
      if found then cleared := cleared + 1; end if;
    else
      if v_status not in ('present','absent','late') then
        skipped := skipped || jsonb_build_object('student_id', v_student, 'reason', 'invalid status');
        continue;
      end if;
      insert into public.attendance_records (institute_id, session_id, student_id, status, note)
      values (inst, v_session_id, v_student, v_status::public.attendance_status, v_note)
      on conflict (session_id, student_id) do update
        set status = excluded.status, note = excluded.note;
      saved := saved + 1;
    end if;
  end loop;

  return jsonb_build_object('session_id', v_session_id, 'saved', saved, 'cleared', cleared, 'skipped', skipped);
end $$;

revoke all on function public.save_attendance(uuid, date, jsonb) from public;
grant execute on function public.save_attendance(uuid, date, jsonb) to authenticated;
