create or replace function public.generate_invoices(
  p_plan_id uuid,
  p_batch_id uuid,
  p_due_date date,
  p_period_label text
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
  v_plan record;
  v_batch_inst uuid;
  v_student uuid;
  created int := 0;
  skipped int := 0;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, caller_role from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;
  if caller_role <> 'admin' then raise exception 'admin only' using errcode = '42501'; end if;

  select * into v_plan from public.fee_plans where id = p_plan_id;
  if v_plan is null or v_plan.institute_id <> inst then
    raise exception 'plan not in your institute' using errcode = '42501';
  end if;
  select institute_id into v_batch_inst from public.batches where id = p_batch_id;
  if v_batch_inst is null or v_batch_inst <> inst then
    raise exception 'batch not in your institute' using errcode = '42501';
  end if;

  -- period_label is the idempotency key for plan invoices; require it so the partial-unique
  -- index (which treats NULL as distinct) actually backstops re-generation.
  if p_period_label is null or btrim(p_period_label) = '' then
    raise exception 'period_label required' using errcode = '22023';
  end if;

  for v_student in
    select e.student_id from public.enrollments e where e.batch_id = p_batch_id
  loop
    if exists (select 1 from public.fee_invoices fi
               where fi.plan_id = p_plan_id and fi.student_id = v_student
                 and fi.period_label is not distinct from p_period_label) then
      skipped := skipped + 1;
      continue;
    end if;
    insert into public.fee_invoices (institute_id, student_id, plan_id, title, amount, due_date, period_label)
    values (inst, v_student, p_plan_id, v_plan.name, v_plan.amount, p_due_date, p_period_label);
    created := created + 1;
  end loop;

  return jsonb_build_object('created', created, 'skipped', skipped);
end $$;

revoke all on function public.generate_invoices(uuid, uuid, date, text) from public;
grant execute on function public.generate_invoices(uuid, uuid, date, text) to authenticated;
