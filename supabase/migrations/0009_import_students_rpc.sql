create or replace function public.import_students(p_batch_id uuid, p_rows jsonb)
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
  rec jsonb;
  v_name text; v_roll text; v_parent text; v_father text; v_mother text;
  existing_id uuid;
  sid uuid;
  created int := 0; updated int := 0; enrolled int := 0;
  skipped jsonb := '[]'::jsonb;
  idx int := 0;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, caller_role from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;

  select institute_id into batch_inst from public.batches where id = p_batch_id;
  if batch_inst is null or batch_inst <> inst then
    raise exception 'batch not in your institute' using errcode = '42501';
  end if;

  if caller_role <> 'admin' then
    if not exists (select 1 from public.batch_teachers bt
                   where bt.batch_id = p_batch_id and bt.teacher_id = caller) then
      raise exception 'you do not own this batch' using errcode = '42501';
    end if;
  end if;

  for rec in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as t(value)
  loop
    idx := idx + 1;
    v_name   := nullif(btrim(rec->>'name'), '');
    v_roll   := nullif(btrim(rec->>'roll_no'), '');
    v_parent := nullif(btrim(rec->>'parent_name'), '');
    v_father := nullif(btrim(rec->>'father_phone'), '');
    v_mother := nullif(btrim(rec->>'mother_phone'), '');

    if v_name is null then
      skipped := skipped || jsonb_build_object('row', idx, 'reason', 'missing name');
      continue;
    end if;

    existing_id := null;
    if v_roll is not null then
      select id into existing_id from public.students
        where institute_id = inst and roll_no = v_roll;
    end if;

    if existing_id is null then
      insert into public.students (institute_id, name, roll_no, parent_name, father_phone, mother_phone)
      values (inst, v_name, v_roll, v_parent, v_father, v_mother)
      returning id into sid;
      created := created + 1;
    else
      -- roll_no matches an existing student. Only update/enroll if the caller already has access
      -- (admin, or the student is enrolled in a batch the caller owns) — otherwise it belongs to
      -- another teacher's student; skip rather than silently hijack/re-parent it.
      if caller_role <> 'admin'
         and not exists (
           select 1 from public.enrollments e
           join public.batch_teachers bt on bt.batch_id = e.batch_id
           where e.student_id = existing_id and bt.teacher_id = caller
         ) then
        skipped := skipped || jsonb_build_object('row', idx, 'reason', 'roll_no belongs to another teacher''s student');
        continue;
      end if;
      -- coalesce: a sparse row must not wipe existing contact fields.
      update public.students
        set name = v_name,
            parent_name = coalesce(v_parent, parent_name),
            father_phone = coalesce(v_father, father_phone),
            mother_phone = coalesce(v_mother, mother_phone)
        where id = existing_id;
      sid := existing_id;
      updated := updated + 1;
    end if;

    insert into public.enrollments (institute_id, student_id, batch_id)
    values (inst, sid, p_batch_id)
    on conflict (student_id, batch_id) do nothing;
    if found then enrolled := enrolled + 1; end if;
  end loop;

  return jsonb_build_object('created', created, 'updated', updated, 'enrolled', enrolled, 'skipped', skipped);
end $$;

revoke all on function public.import_students(uuid, jsonb) from public;
grant execute on function public.import_students(uuid, jsonb) to authenticated;
