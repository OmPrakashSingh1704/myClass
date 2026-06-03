create or replace function public.teacher_owns_exam(p_exam uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exams e join public.batch_teachers bt on bt.batch_id = e.batch_id
    where e.id = p_exam and bt.teacher_id = auth.uid()
  )
$$;
create or replace function public.is_my_exam(p_exam uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exams e join public.enrollments en on en.batch_id = e.batch_id
    where e.id = p_exam and public.is_my_student(en.student_id)
  )
$$;
revoke all on function public.teacher_owns_exam(uuid) from public;
revoke all on function public.is_my_exam(uuid) from public;
grant execute on function public.teacher_owns_exam(uuid) to authenticated;
grant execute on function public.is_my_exam(uuid) to authenticated;

alter table public.marksheet_templates enable row level security;
create policy mt_select on public.marksheet_templates for select
  using (institute_id = public.jwt_institute_id() and public.jwt_role() in ('admin','teacher'));
create policy mt_write_admin on public.marksheet_templates for all
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin')
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');

alter table public.template_subjects enable row level security;
create policy ts_select on public.template_subjects for select
  using (institute_id = public.jwt_institute_id() and public.jwt_role() in ('admin','teacher'));
create policy ts_write_admin on public.template_subjects for all
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin')
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');

alter table public.exams enable row level security;
create policy exams_select on public.exams for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id) or public.is_my_exam(id)));
create policy exams_insert on public.exams for insert
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));
create policy exams_update on public.exams for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)))
  with check (institute_id = public.jwt_institute_id());
create policy exams_delete on public.exams for delete
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));

alter table public.exam_subjects enable row level security;
create policy es_select on public.exam_subjects for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id) or public.is_my_exam(exam_id)));
create policy es_insert on public.exam_subjects for insert
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)));
create policy es_update on public.exam_subjects for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)))
  with check (institute_id = public.jwt_institute_id());
create policy es_delete on public.exam_subjects for delete
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)));

alter table public.marks enable row level security;
create policy marks_select on public.marks for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id) or public.is_my_student(student_id)));
create policy marks_insert on public.marks for insert
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)));
create policy marks_update on public.marks for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)))
  with check (institute_id = public.jwt_institute_id());
create policy marks_delete on public.marks for delete
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)));
