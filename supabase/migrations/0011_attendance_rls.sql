-- Recursion-safe ownership predicate for records (scopes by the session's batch).
create or replace function public.teacher_owns_session(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.attendance_sessions s
    join public.batch_teachers bt on bt.batch_id = s.batch_id
    where s.id = p_session and bt.teacher_id = auth.uid()
  )
$$;
revoke all on function public.teacher_owns_session(uuid) from public;
grant execute on function public.teacher_owns_session(uuid) to authenticated;

-- Enrollment invariant for records (defense-in-depth: RLS must not be weaker than save_attendance).
-- SECURITY DEFINER so it reads sessions/enrollments without policy recursion.
create or replace function public.student_enrolled_in_session(p_session uuid, p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.attendance_sessions s
    join public.enrollments e on e.batch_id = s.batch_id
    where s.id = p_session and e.student_id = p_student
  )
$$;
revoke all on function public.student_enrolled_in_session(uuid, uuid) from public;
grant execute on function public.student_enrolled_in_session(uuid, uuid) to authenticated;

-- ATTENDANCE_SESSIONS
alter table public.attendance_sessions enable row level security;
create policy attendance_sessions_select on public.attendance_sessions for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));
create policy attendance_sessions_insert on public.attendance_sessions for insert
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));
create policy attendance_sessions_update on public.attendance_sessions for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)))
  with check (institute_id = public.jwt_institute_id());
create policy attendance_sessions_delete on public.attendance_sessions for delete
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));

-- ATTENDANCE_RECORDS
alter table public.attendance_records enable row level security;
create policy attendance_records_select on public.attendance_records for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_session(session_id)));
create policy attendance_records_insert on public.attendance_records for insert
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_session(session_id))
              and public.student_enrolled_in_session(session_id, student_id));
create policy attendance_records_update on public.attendance_records for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_session(session_id)))
  with check (institute_id = public.jwt_institute_id()
              and public.student_enrolled_in_session(session_id, student_id));
create policy attendance_records_delete on public.attendance_records for delete
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_session(session_id)));
