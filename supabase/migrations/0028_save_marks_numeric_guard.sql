create or replace function public.save_marks(p_exam_id uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  caller uuid := auth.uid();
  inst uuid; crole text; einst uuid; ebatch uuid;
  rec jsonb; v_student uuid; v_subj uuid; v_obt text; v_max numeric; v_num numeric;
  saved int := 0; cleared int := 0; skipped jsonb := '[]'::jsonb;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, crole from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;

  select institute_id, batch_id into einst, ebatch from public.exams where id = p_exam_id;
  if einst is null or einst <> inst then raise exception 'exam not in your institute' using errcode = '42501'; end if;
  if crole <> 'admin'
     and not exists (select 1 from public.batch_teachers bt where bt.batch_id = ebatch and bt.teacher_id = caller) then
    raise exception 'you do not own this exam' using errcode = '42501';
  end if;

  for rec in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as t(value)
  loop
    v_student := nullif(rec->>'student_id','')::uuid;
    v_subj    := nullif(rec->>'exam_subject_id','')::uuid;
    v_obt     := nullif(btrim(rec->>'obtained_marks'), '');

    if v_student is null or v_subj is null then
      skipped := skipped || jsonb_build_object('reason','missing ids'); continue;
    end if;
    select max_marks into v_max from public.exam_subjects where id = v_subj and exam_id = p_exam_id;
    if v_max is null then
      skipped := skipped || jsonb_build_object('student_id', v_student, 'reason','subject not in exam'); continue;
    end if;
    if not exists (select 1 from public.enrollments e where e.student_id = v_student and e.batch_id = ebatch) then
      skipped := skipped || jsonb_build_object('student_id', v_student, 'reason','not enrolled'); continue;
    end if;

    if v_obt is null then
      delete from public.marks where exam_subject_id = v_subj and student_id = v_student;
      if found then cleared := cleared + 1; end if;
    else
      begin
        v_num := v_obt::numeric;
      exception when others then
        skipped := skipped || jsonb_build_object('student_id', v_student, 'reason','not a number');
        continue;
      end;
      if v_num < 0 or v_num > v_max then
        skipped := skipped || jsonb_build_object('student_id', v_student, 'reason','out of range'); continue;
      end if;
      insert into public.marks (institute_id, exam_id, exam_subject_id, student_id, obtained_marks)
      values (inst, p_exam_id, v_subj, v_student, v_num)
      on conflict (exam_subject_id, student_id) do update set obtained_marks = excluded.obtained_marks;
      saved := saved + 1;
    end if;
  end loop;

  return jsonb_build_object('saved', saved, 'cleared', cleared, 'skipped', skipped);
end $$;

revoke all on function public.save_marks(uuid, jsonb) from public;
grant execute on function public.save_marks(uuid, jsonb) to authenticated;
