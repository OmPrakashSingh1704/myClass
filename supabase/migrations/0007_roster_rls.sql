-- Ownership helpers. SECURITY DEFINER so they evaluate against raw tables and do NOT
-- recurse into the policies of batch_teachers/enrollments. Scoped to the caller via auth.uid().
create or replace function public.teacher_owns_batch(b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.batch_teachers bt
    where bt.batch_id = b and bt.teacher_id = auth.uid()
  )
$$;

create or replace function public.teacher_can_access_student(s uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.enrollments e
    join public.batch_teachers bt on bt.batch_id = e.batch_id
    where e.student_id = s and bt.teacher_id = auth.uid()
  )
$$;

revoke all on function public.teacher_owns_batch(uuid) from public;
revoke all on function public.teacher_can_access_student(uuid) from public;
grant execute on function public.teacher_owns_batch(uuid) to authenticated;
grant execute on function public.teacher_can_access_student(uuid) to authenticated;

-- BATCHES
alter table public.batches enable row level security;
create policy batches_select on public.batches for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(id)));
create policy batches_insert on public.batches for insert
  with check (institute_id = public.jwt_institute_id()
              and public.jwt_role() in ('admin','teacher'));
create policy batches_update on public.batches for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(id)))
  with check (institute_id = public.jwt_institute_id());
create policy batches_delete on public.batches for delete
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(id)));

-- BATCH_TEACHERS
alter table public.batch_teachers enable row level security;
create policy batch_teachers_select on public.batch_teachers for select
  using (institute_id = public.jwt_institute_id());
-- admin-only: teacher self-assignment happens ONLY via the create_batch SECURITY DEFINER RPC.
-- (A teacher self-insert policy would let any teacher self-assign onto another teacher's batch.)
create policy batch_teachers_insert on public.batch_teachers for insert
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
create policy batch_teachers_delete on public.batch_teachers for delete
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');

-- STUDENTS (teacher creation via import_students RPC; no direct teacher insert)
alter table public.students enable row level security;
create policy students_select on public.students for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_student(id)));
create policy students_insert on public.students for insert
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
create policy students_update on public.students for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_student(id)))
  with check (institute_id = public.jwt_institute_id());
create policy students_delete on public.students for delete
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_student(id)));

-- ENROLLMENTS
alter table public.enrollments enable row level security;
create policy enrollments_select on public.enrollments for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));
create policy enrollments_insert on public.enrollments for insert
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));
create policy enrollments_delete on public.enrollments for delete
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));
