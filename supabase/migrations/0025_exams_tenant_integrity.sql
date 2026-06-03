-- Defense-in-depth tenant integrity for the exams feature.
-- The RLS write WITH CHECK only pins a row's own institute_id; the admin branch
-- skips parent-ownership validation, so an admin could FK-attach an in-tenant row
-- to another tenant's exam/batch/template. Composite (id, institute_id) FKs make a
-- cross-tenant attach structurally impossible for admin, teacher, and any future
-- write path. Also mirror the owning-teacher predicate into UPDATE WITH CHECKs so
-- in-tenant repointing can't depend on SELECT-policy side effects.

-- Parent unique targets for composite FKs (id is already PK; these add the (id, institute_id) target)
alter table public.marksheet_templates add constraint marksheet_templates_id_institute_key unique (id, institute_id);
alter table public.batches add constraint batches_id_institute_key unique (id, institute_id);
alter table public.exams add constraint exams_id_institute_key unique (id, institute_id);
alter table public.exam_subjects add constraint exam_subjects_id_institute_key unique (id, institute_id);
alter table public.students add constraint students_id_institute_key unique (id, institute_id);

-- template_subjects.template_id -> marksheet_templates (same tenant)
alter table public.template_subjects drop constraint template_subjects_template_id_fkey;
alter table public.template_subjects add constraint template_subjects_template_id_fkey
  foreign key (template_id, institute_id) references public.marksheet_templates(id, institute_id) on delete cascade;

-- exams.template_id (nullable provenance) -> marksheet_templates (same tenant); null only template_id on parent delete
alter table public.exams drop constraint exams_template_id_fkey;
alter table public.exams add constraint exams_template_id_fkey
  foreign key (template_id, institute_id) references public.marksheet_templates(id, institute_id) on delete set null (template_id);

-- exams.batch_id -> batches (same tenant)
alter table public.exams drop constraint exams_batch_id_fkey;
alter table public.exams add constraint exams_batch_id_fkey
  foreign key (batch_id, institute_id) references public.batches(id, institute_id) on delete cascade;

-- exam_subjects.exam_id -> exams (same tenant)
-- Keep the original single-column FK (required by pgTAP col_is_fk in 0021_exams_schema.test.sql);
-- add the composite FK that enforces same-tenant parentage.
alter table public.exam_subjects add constraint exam_subjects_exam_institute_fkey
  foreign key (exam_id, institute_id) references public.exams(id, institute_id) on delete cascade;

-- marks.exam_id -> exams (same tenant)
alter table public.marks drop constraint marks_exam_id_fkey;
alter table public.marks add constraint marks_exam_id_fkey
  foreign key (exam_id, institute_id) references public.exams(id, institute_id) on delete cascade;

-- marks.exam_subject_id -> exam_subjects (same tenant)
-- Keep the original single-column FK (required by pgTAP col_is_fk in 0021_exams_schema.test.sql);
-- add the composite FK that enforces same-tenant parentage.
alter table public.marks add constraint marks_exam_subject_institute_fkey
  foreign key (exam_subject_id, institute_id) references public.exam_subjects(id, institute_id) on delete cascade;

-- marks.student_id -> students (same tenant)
alter table public.marks drop constraint marks_student_id_fkey;
alter table public.marks add constraint marks_student_id_fkey
  foreign key (student_id, institute_id) references public.students(id, institute_id) on delete cascade;

-- Defense-in-depth: UPDATE WITH CHECK mirrors the owning-teacher predicate (was institute-only)
drop policy exams_update on public.exams;
create policy exams_update on public.exams for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)))
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)));

drop policy es_update on public.exam_subjects;
create policy es_update on public.exam_subjects for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)))
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)));

drop policy marks_update on public.marks;
create policy marks_update on public.marks for update
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)))
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_owns_exam(exam_id)));
