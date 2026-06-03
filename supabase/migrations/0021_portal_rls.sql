-- Portal ownership helpers (SECURITY DEFINER, recursion-safe).
create or replace function public.is_my_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.students s
                 where s.id = p_student and s.profile_id = auth.uid())
      or exists (select 1 from public.parent_links pl
                 where pl.student_id = p_student and pl.parent_profile_id = auth.uid())
$$;
create or replace function public.is_my_invoice(p_invoice uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fee_invoices i
                 where i.id = p_invoice and public.is_my_student(i.student_id))
$$;
create or replace function public.session_has_my_student(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attendance_records r
                 where r.session_id = p_session and public.is_my_student(r.student_id))
$$;
revoke all on function public.is_my_student(uuid) from public;
revoke all on function public.is_my_invoice(uuid) from public;
revoke all on function public.session_has_my_student(uuid) from public;
grant execute on function public.is_my_student(uuid) to authenticated;
grant execute on function public.is_my_invoice(uuid) to authenticated;
grant execute on function public.session_has_my_student(uuid) to authenticated;

drop policy students_select on public.students;
create policy students_select on public.students for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_student(id)
              or public.is_my_student(id)));

drop policy attendance_records_select on public.attendance_records;
create policy attendance_records_select on public.attendance_records for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_session(session_id)
              or public.is_my_student(student_id)));

drop policy attendance_sessions_select on public.attendance_sessions;
create policy attendance_sessions_select on public.attendance_sessions for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)
              or public.session_has_my_student(id)));

drop policy fee_invoices_select on public.fee_invoices;
create policy fee_invoices_select on public.fee_invoices for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_student(student_id)
              or public.is_my_student(student_id)));

drop policy fee_payments_select on public.fee_payments;
create policy fee_payments_select on public.fee_payments for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_invoice(invoice_id)
              or public.is_my_invoice(invoice_id)));

alter table public.parent_links enable row level security;
create policy parent_links_select on public.parent_links for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or parent_profile_id = auth.uid()));
create policy parent_links_insert on public.parent_links for insert
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
create policy parent_links_delete on public.parent_links for delete
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
