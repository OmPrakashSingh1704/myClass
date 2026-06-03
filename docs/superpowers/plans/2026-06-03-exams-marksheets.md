# Exams & Marksheets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reusable marksheet templates → exams (subjects snapshotted) → per-student marks grid → PDF marksheet, under multi-tenant + teacher-ownership + portal RLS.

**Architecture:** 5 tables reuse the established recipe. Templates are admin-managed (staff-readable); exams/marks are admin-or-owning-teacher (write) with portal read via `is_my_student`/`is_my_exam`. `create_exam` snapshots template subjects into `exam_subjects`; `save_marks` upserts/clears with validation (mirrors `save_attendance`). A 3rd Edge Function `marksheet` (Deno + pdf-lib) renders the per-student PDF, authorized by RLS. A pure `buildMarksheet` helper (unit-tested) mirrors the PDF math.

**Tech Stack:** Supabase Postgres + RLS, pgTAP, Supabase Edge Functions (Deno + `npm:pdf-lib`), Next.js 16 App Router + TS, `@supabase/ssr`, Vitest, Playwright.

---

## File Structure

```
supabase/migrations/
  0023_exams_schema.sql        marksheet_templates, template_subjects, exams, exam_subjects, marks
  0024_exams_rls.sql           teacher_owns_exam/is_my_exam + RLS on 5 tables
  0025_create_exam_rpc.sql
  0026_save_marks_rpc.sql
supabase/tests/
  0021_exams_schema.test.sql
  0022_exams_rls.test.sql
  0023_create_exam.test.sql
  0024_save_marks.test.sql
supabase/functions/marksheet/index.ts
lib/exams/marksheet.ts          buildMarksheet (pure, unit-tested)
app/dashboard/
  page.tsx                      (modify) admin Templates link; portal Marks link
  templates/page.tsx            admin: create template + subjects, list
  templates/template-form.tsx   client: create template + subjects
  batches/[batchId]/exams/page.tsx        exams list + new-exam
  batches/[batchId]/exams/new-exam.tsx    client: create_exam from a template
  batches/[batchId]/exams/[examId]/page.tsx   marks grid (server load)
  batches/[batchId]/exams/[examId]/marks-grid.tsx  client: save_marks + download marksheet
  me/marks/page.tsx             portal: my/child exams + results
  download-marksheet.tsx        client: invoke marksheet, save blob
tests/unit/marksheet.test.ts
tests/e2e/exams.spec.ts
```

---

## Task 1: Exams schema + pgTAP test

**Files:** Create `supabase/migrations/0023_exams_schema.sql`; Test `supabase/tests/0021_exams_schema.test.sql`

- [ ] **Step 1: Write the failing schema test**

`supabase/tests/0021_exams_schema.test.sql`:
```sql
begin;
select plan(12);

select has_table('public', 'marksheet_templates', 'marksheet_templates exists');
select has_table('public', 'template_subjects', 'template_subjects exists');
select has_table('public', 'exams', 'exams exists');
select has_table('public', 'exam_subjects', 'exam_subjects exists');
select has_table('public', 'marks', 'marks exists');

select col_is_fk('public', 'exam_subjects', 'exam_id', 'exam_subjects.exam_id FK');
select col_is_fk('public', 'marks', 'exam_subject_id', 'marks.exam_subject_id FK');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='marks'
     and indexdef ilike '%unique%exam_subject_id%student_id%'),
  1, 'unique(exam_subject_id, student_id) on marks');
select isnt(
  (select pg_get_constraintdef(oid) from pg_constraint
     where conrelid='public.template_subjects'::regclass and contype='c'
       and pg_get_constraintdef(oid) ilike '%pass_marks%max_marks%'),
  null, 'template_subjects has pass_marks <= max_marks check');
select isnt(
  (select pg_get_constraintdef(oid) from pg_constraint
     where conrelid='public.marks'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%obtained_marks >%'),
  null, 'marks has obtained_marks >= 0 check');
select has_trigger('public', 'exams', 'exams_set_updated_at', 'exams updated_at trigger');
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='exams' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'exams.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails** — `npm run test:db` (tables missing). RED.

- [ ] **Step 3: Write the migration**

`supabase/migrations/0023_exams_schema.sql`:
```sql
create table public.marksheet_templates (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  name text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger marksheet_templates_set_updated_at before update on public.marksheet_templates
  for each row execute function public.set_updated_at();

create table public.template_subjects (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  template_id uuid not null references public.marksheet_templates(id) on delete cascade,
  name text not null,
  max_marks numeric(6,2) not null check (max_marks > 0),
  pass_marks numeric(6,2) not null default 0 check (pass_marks >= 0 and pass_marks <= max_marks),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index template_subjects_template_idx on public.template_subjects(template_id);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  template_id uuid references public.marksheet_templates(id) on delete set null,
  batch_id uuid not null references public.batches(id) on delete cascade,
  name text not null,
  exam_date date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index exams_batch_idx on public.exams(batch_id);
create trigger exams_set_updated_at before update on public.exams
  for each row execute function public.set_updated_at();

create table public.exam_subjects (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  name text not null,
  max_marks numeric(6,2) not null check (max_marks > 0),
  pass_marks numeric(6,2) not null default 0 check (pass_marks >= 0 and pass_marks <= max_marks),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index exam_subjects_exam_idx on public.exam_subjects(exam_id);

create table public.marks (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  exam_subject_id uuid not null references public.exam_subjects(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  obtained_marks numeric(6,2) not null check (obtained_marks >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exam_subject_id, student_id)
);
create index marks_exam_idx on public.marks(exam_id);
create index marks_student_idx on public.marks(student_id);
create trigger marks_set_updated_at before update on public.marks
  for each row execute function public.set_updated_at();
```

- [ ] **Step 4: Apply and run** — `npm run db:reset; npm run test:db` → 12/12 + all prior green. (Adjust an indexdef predicate only if formatting differs; set plan() to real count if off.)

- [ ] **Step 5: Commit**
```bash
git add supabase/migrations/0023_exams_schema.sql supabase/tests/0021_exams_schema.test.sql
git commit -m "feat(db): exams schema (templates, subjects, exams, exam_subjects, marks)"
```

---

## Task 2: Exams RLS + isolation tests (security backbone)

**Files:** Create `supabase/migrations/0024_exams_rls.sql`; Test `supabase/tests/0022_exams_rls.test.sql`

- [ ] **Step 1: Write the failing isolation test**

`supabase/tests/0022_exams_rls.test.sql`:
```sql
begin;
select plan(13);

insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'Inst A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Inst B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000aa01', 'adminA@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e2', 'T2@t.dev'),
  ('a0000000-0000-0000-0000-0000000000c1', 'stud1@t.dev'),
  ('b0000000-0000-0000-0000-00000000bb01', 'adminB@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-00000000aa01', 'a0000000-0000-0000-0000-0000000000a1', 'admin'),
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-0000000000a1', 'student'),
  ('b0000000-0000-0000-0000-00000000bb01', 'b0000000-0000-0000-0000-0000000000b1', 'admin');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000a1', 'X'),
  ('00000000-0000-0000-0000-0000000000b9', 'a0000000-0000-0000-0000-0000000000a1', 'Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000e1'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9', 'a0000000-0000-0000-0000-0000000000e2');
insert into public.students (id, institute_id, name, profile_id) values
  ('00000000-0000-0000-0000-0000000000c8', 'a0000000-0000-0000-0000-0000000000a1', 'S One', 'a0000000-0000-0000-0000-0000000000c1');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000b8');
insert into public.marksheet_templates (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000t1', 'a0000000-0000-0000-0000-0000000000a1', 'Term');
insert into public.exams (id, institute_id, batch_id, name) values
  ('00000000-0000-0000-0000-0000000000x1', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', 'Exam X'),
  ('00000000-0000-0000-0000-0000000000x2', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9', 'Exam Y');
insert into public.exam_subjects (id, institute_id, exam_id, name, max_marks, pass_marks) values
  ('00000000-0000-0000-0000-00000000es1', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000x1', 'Math', 100, 33);
insert into public.marks (institute_id, exam_id, exam_subject_id, student_id, obtained_marks) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000x1', '00000000-0000-0000-0000-00000000es1', '00000000-0000-0000-0000-0000000000c8', 77);

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

-- Teacher T1 (owns X) sees Exam X + its marks, NOT Exam Y
select pg_temp.act('a0000000-0000-0000-0000-0000000000e1','a0000000-0000-0000-0000-0000000000a1','teacher');
select is((select count(*)::int from public.exams), 1, 'T1 sees only their batch exam');
select is((select name from public.exams), 'Exam X', 'T1 sees Exam X');
select is((select count(*)::int from public.marks), 1, 'T1 sees marks for their exam');
select is((select count(*)::int from public.marksheet_templates), 1, 'staff (teacher) can read templates');
-- T1 cannot create a template (admin-only)
select throws_ok(
  $i$ insert into public.marksheet_templates (name) values ('x') $i$,
  '42501', null, 'teacher cannot create a template');
-- T1 cannot write marks into Exam Y (not owner)
select throws_ok(
  $i$ insert into public.marks (exam_id, exam_subject_id, student_id, obtained_marks)
      values ('00000000-0000-0000-0000-0000000000x2','00000000-0000-0000-0000-00000000es1','00000000-0000-0000-0000-0000000000c8', 10) $i$,
  '42501', null, 'T1 cannot write marks into another batch exam');

-- Student (login c1 = S One in batch X) sees Exam X + own marks; cannot see templates; cannot write
select pg_temp.act('a0000000-0000-0000-0000-0000000000c1','a0000000-0000-0000-0000-0000000000a1','student');
select is((select count(*)::int from public.exams), 1, 'student sees their batch exam');
select is((select count(*)::int from public.marks), 1, 'student sees their own marks');
select is((select count(*)::int from public.marksheet_templates), 0, 'student sees no templates');
select throws_ok(
  $i$ insert into public.marks (exam_id, exam_subject_id, student_id, obtained_marks)
      values ('00000000-0000-0000-0000-0000000000x1','00000000-0000-0000-0000-00000000es1','00000000-0000-0000-0000-0000000000c8', 99) $i$,
  '42501', null, 'student cannot write marks');

-- Admin A sees both exams
select pg_temp.act('a0000000-0000-0000-0000-00000000aa01','a0000000-0000-0000-0000-0000000000a1','admin');
select is((select count(*)::int from public.exams), 2, 'admin sees all exams');

-- Admin B (cross-tenant) sees none
select pg_temp.act('b0000000-0000-0000-0000-00000000bb01','b0000000-0000-0000-0000-0000000000b1','admin');
select is((select count(*)::int from public.exams), 0, 'admin B sees no A exams');
select is((select count(*)::int from public.marks), 0, 'admin B sees no A marks');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails** — `npm run test:db`. RED.

- [ ] **Step 3: Write the RLS migration**

`supabase/migrations/0024_exams_rls.sql`:
```sql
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

-- TEMPLATES + TEMPLATE_SUBJECTS: staff read, admin write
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

-- EXAMS: admin/owning-teacher write; portal read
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

-- EXAM_SUBJECTS: admin/owning-teacher write; portal read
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

-- MARKS: admin/owning-teacher write; portal read (own student)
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
```

- [ ] **Step 4: Run to confirm it passes** — `npm run db:reset; npm run test:db` → 13/13 + all prior green. Set plan() to actual if it differs.

- [ ] **Step 5: Commit**
```bash
git add supabase/migrations/0024_exams_rls.sql supabase/tests/0022_exams_rls.test.sql
git commit -m "feat(db): exams RLS (staff templates, owning-teacher exams/marks, portal read) + isolation tests"
```

---

## Task 3: `create_exam` RPC + test

**Files:** Create `supabase/migrations/0025_create_exam_rpc.sql`; Test `supabase/tests/0023_create_exam.test.sql`

- [ ] **Step 1: Failing test** `supabase/tests/0023_create_exam.test.sql`:
```sql
begin;
select plan(4);

insert into public.institutes (id, name) values ('d0000000-0000-0000-0000-0000000000d1', 'Inst D');
insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  ('d0000000-0000-0000-0000-0000000000e2', 'T2@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('d0000000-0000-0000-0000-0000000000e1', 'd0000000-0000-0000-0000-0000000000d1', 'teacher'),
  ('d0000000-0000-0000-0000-0000000000e2', 'd0000000-0000-0000-0000-0000000000d1', 'teacher');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000d8', 'd0000000-0000-0000-0000-0000000000d1', 'X'),
  ('00000000-0000-0000-0000-0000000000d9', 'd0000000-0000-0000-0000-0000000000d1', 'Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d8', 'd0000000-0000-0000-0000-0000000000e1'),
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d9', 'd0000000-0000-0000-0000-0000000000e2');
insert into public.marksheet_templates (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000t1', 'd0000000-0000-0000-0000-0000000000d1', 'Term');
insert into public.template_subjects (institute_id, template_id, name, max_marks, pass_marks, position) values
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000t1', 'Math', 100, 33, 0),
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000t1', 'Science', 50, 17, 1);

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

-- T1 owns batch X: create an exam from the template
select pg_temp.act('d0000000-0000-0000-0000-0000000000e1','d0000000-0000-0000-0000-0000000000d1','teacher');
select lives_ok(
  $r$ select public.create_exam('00000000-0000-0000-0000-0000000000t1','00000000-0000-0000-0000-0000000000d8','Mid Term', date '2026-06-15') $r$,
  'owning teacher creates an exam');
-- exam_subjects snapshotted (2 subjects, copied max/pass)
select is((select count(*)::int from public.exam_subjects es join public.exams e on e.id=es.exam_id where e.batch_id='00000000-0000-0000-0000-0000000000d8'),
  2, 'two subjects snapshotted');
select is((select max_marks::int from public.exam_subjects where name='Math' limit 1), 100, 'Math max copied');
-- T2 does NOT own batch X -> rejected
select pg_temp.act('d0000000-0000-0000-0000-0000000000e2','d0000000-0000-0000-0000-0000000000d1','teacher');
select throws_ok(
  $r$ select public.create_exam('00000000-0000-0000-0000-0000000000t1','00000000-0000-0000-0000-0000000000d8','X', null) $r$,
  '42501', null, 'non-owner teacher cannot create an exam for the batch');

select * from finish();
rollback;
```

- [ ] **Step 2: Run → FAIL** (`create_exam` missing). RED.

- [ ] **Step 3: Write the RPC** `supabase/migrations/0025_create_exam_rpc.sql`:
```sql
create or replace function public.create_exam(
  p_template_id uuid, p_batch_id uuid, p_name text, p_exam_date date
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  caller uuid := auth.uid();
  inst uuid; crole text; tinst uuid; binst uuid; new_exam uuid;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, crole from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;
  if p_name is null or btrim(p_name) = '' then raise exception 'name required' using errcode = '22023'; end if;

  select institute_id into tinst from public.marksheet_templates where id = p_template_id;
  if tinst is null or tinst <> inst then raise exception 'template not in your institute' using errcode = '42501'; end if;
  select institute_id into binst from public.batches where id = p_batch_id;
  if binst is null or binst <> inst then raise exception 'batch not in your institute' using errcode = '42501'; end if;
  if crole <> 'admin'
     and not exists (select 1 from public.batch_teachers bt where bt.batch_id = p_batch_id and bt.teacher_id = caller) then
    raise exception 'you do not own this batch' using errcode = '42501';
  end if;

  insert into public.exams (institute_id, template_id, batch_id, name, exam_date, created_by)
  values (inst, p_template_id, p_batch_id, btrim(p_name), p_exam_date, caller)
  returning id into new_exam;

  insert into public.exam_subjects (institute_id, exam_id, name, max_marks, pass_marks, position)
  select inst, new_exam, name, max_marks, pass_marks, position
  from public.template_subjects where template_id = p_template_id order by position;

  return new_exam;
end $$;

revoke all on function public.create_exam(uuid, uuid, text, date) from public;
grant execute on function public.create_exam(uuid, uuid, text, date) to authenticated;
```

- [ ] **Step 4: Run → PASS** (`npm run db:reset; npm run test:db`, 4/4 + all green).

- [ ] **Step 5: Commit**
```bash
git add supabase/migrations/0025_create_exam_rpc.sql supabase/tests/0023_create_exam.test.sql
git commit -m "feat(db): create_exam RPC (snapshot template subjects, ownership guard)"
```

---

## Task 4: `save_marks` RPC + test

**Files:** Create `supabase/migrations/0026_save_marks_rpc.sql`; Test `supabase/tests/0024_save_marks.test.sql`

- [ ] **Step 1: Failing test** `supabase/tests/0024_save_marks.test.sql`:
```sql
begin;
select plan(7);

insert into public.institutes (id, name) values ('e0000000-0000-0000-0000-0000000000e1', 'Inst E');
insert into auth.users (id, email) values
  ('e0000000-0000-0000-0000-0000000000t1', 'T1@t.dev'),
  ('e0000000-0000-0000-0000-0000000000t2', 'T2@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('e0000000-0000-0000-0000-0000000000t1', 'e0000000-0000-0000-0000-0000000000e1', 'teacher'),
  ('e0000000-0000-0000-0000-0000000000t2', 'e0000000-0000-0000-0000-0000000000e1', 'teacher');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000d8', 'e0000000-0000-0000-0000-0000000000e1', 'X'),
  ('00000000-0000-0000-0000-0000000000d9', 'e0000000-0000-0000-0000-0000000000e1', 'Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d8', 'e0000000-0000-0000-0000-0000000000t1'),
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d9', 'e0000000-0000-0000-0000-0000000000t2');
insert into public.students (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000a8', 'e0000000-0000-0000-0000-0000000000e1', 'S1'),
  ('00000000-0000-0000-0000-0000000000a9', 'e0000000-0000-0000-0000-0000000000e1', 'S2 (not enrolled)');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000d8');
insert into public.exams (id, institute_id, batch_id, name) values
  ('00000000-0000-0000-0000-0000000000x1', 'e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d8', 'Exam');
insert into public.exam_subjects (id, institute_id, exam_id, name, max_marks, pass_marks) values
  ('00000000-0000-0000-0000-00000000es1', 'e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000x1', 'Math', 100, 33);

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('e0000000-0000-0000-0000-0000000000t1','e0000000-0000-0000-0000-0000000000e1','teacher');

-- save 1 valid; 1 over-max (skip); 1 not-enrolled (skip)
select is(
  public.save_marks('00000000-0000-0000-0000-0000000000x1', $j$[
    {"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-00000000es1","obtained_marks":77},
    {"student_id":"00000000-0000-0000-0000-0000000000a9","exam_subject_id":"00000000-0000-0000-0000-00000000es1","obtained_marks":50}
  ]$j$::jsonb) ->> 'saved', '1', 'saves enrolled student, skips non-enrolled');
select is((select obtained_marks::int from public.marks where student_id='00000000-0000-0000-0000-0000000000a8'), 77, 'mark stored');
-- over-max rejected (skip)
select is(
  jsonb_array_length(
    public.save_marks('00000000-0000-0000-0000-0000000000x1', $j$[
      {"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-00000000es1","obtained_marks":150}
    ]$j$::jsonb) -> 'skipped'),
  1, 'over-max is skipped');
select is((select obtained_marks::int from public.marks where student_id='00000000-0000-0000-0000-0000000000a8'), 77, 'over-max did not overwrite');
-- edit + clear (null)
select is(
  public.save_marks('00000000-0000-0000-0000-0000000000x1', $j$[
    {"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-00000000es1","obtained_marks":null}
  ]$j$::jsonb) ->> 'cleared', '1', 'null clears the mark');
select is((select count(*)::int from public.marks where exam_id='00000000-0000-0000-0000-0000000000x1'), 0, 'mark removed');

-- non-owner teacher rejected
select pg_temp.act('e0000000-0000-0000-0000-0000000000t2','e0000000-0000-0000-0000-0000000000e1','teacher');
select throws_ok(
  $r$ select public.save_marks('00000000-0000-0000-0000-0000000000x1', $j$[{"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-00000000es1","obtained_marks":10}]$j$::jsonb) $r$,
  '42501', null, 'non-owner teacher cannot save marks');

select * from finish();
rollback;
```

- [ ] **Step 2: Run → FAIL** (`save_marks` missing). RED.

- [ ] **Step 3: Write the RPC** `supabase/migrations/0026_save_marks_rpc.sql`:
```sql
create or replace function public.save_marks(p_exam_id uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  caller uuid := auth.uid();
  inst uuid; crole text; einst uuid; ebatch uuid;
  rec jsonb; v_student uuid; v_subj uuid; v_obt text; v_max numeric;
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
      if v_obt::numeric < 0 or v_obt::numeric > v_max then
        skipped := skipped || jsonb_build_object('student_id', v_student, 'reason','out of range'); continue;
      end if;
      insert into public.marks (institute_id, exam_id, exam_subject_id, student_id, obtained_marks)
      values (inst, p_exam_id, v_subj, v_student, v_obt::numeric)
      on conflict (exam_subject_id, student_id) do update set obtained_marks = excluded.obtained_marks;
      saved := saved + 1;
    end if;
  end loop;

  return jsonb_build_object('saved', saved, 'cleared', cleared, 'skipped', skipped);
end $$;

revoke all on function public.save_marks(uuid, jsonb) from public;
grant execute on function public.save_marks(uuid, jsonb) to authenticated;
```

- [ ] **Step 4: Run → PASS** (7/7 + all green).

- [ ] **Step 5: Commit**
```bash
git add supabase/migrations/0026_save_marks_rpc.sql supabase/tests/0024_save_marks.test.sql
git commit -m "feat(db): save_marks RPC (upsert/clear, enrollment + over-max validation, ownership)"
```

---

## Task 5: `buildMarksheet` helper (TDD)

**Files:** Create `lib/exams/marksheet.ts`; Test `tests/unit/marksheet.test.ts`

- [ ] **Step 1: Failing test** `tests/unit/marksheet.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { buildMarksheet, gradeFor } from '@/lib/exams/marksheet'

const subjects = [
  { id: 's1', name: 'Math', max_marks: 100, pass_marks: 33, position: 0 },
  { id: 's2', name: 'Science', max_marks: 50, pass_marks: 17, position: 1 },
]

describe('gradeFor', () => {
  it('bands at boundaries', () => {
    expect(gradeFor(90)).toBe('A'); expect(gradeFor(75)).toBe('B'); expect(gradeFor(60)).toBe('C')
    expect(gradeFor(40)).toBe('D'); expect(gradeFor(39.9)).toBe('F'); expect(gradeFor(null)).toBe('—')
  })
})

describe('buildMarksheet', () => {
  it('computes per-subject pass/fail, totals, %, grade, result', () => {
    const m = buildMarksheet(subjects, [
      { exam_subject_id: 's1', obtained_marks: 80 },  // pass
      { exam_subject_id: 's2', obtained_marks: 10 },  // < pass 17 -> fail
    ])
    expect(m.rows.find((r) => r.id === 's1')).toMatchObject({ obtained: 80, passed: true })
    expect(m.rows.find((r) => r.id === 's2')).toMatchObject({ obtained: 10, passed: false })
    expect(m).toMatchObject({ totalObtained: 90, totalMax: 150, pct: 60, grade: 'C', result: 'Pass' })
  })
  it('unmarked subject counts as 0 and not passed; result Fail below 40%', () => {
    const m = buildMarksheet(subjects, [{ exam_subject_id: 's1', obtained_marks: 50 }])
    const sci = m.rows.find((r) => r.id === 's2')!
    expect(sci.obtained).toBeNull(); expect(sci.passed).toBe(false)
    expect(m).toMatchObject({ totalObtained: 50, totalMax: 150, pct: 33, grade: 'F', result: 'Fail' })
  })
  it('empty exam -> pct null, grade/result dash', () => {
    const m = buildMarksheet([], [])
    expect(m).toMatchObject({ totalMax: 0, pct: null, grade: '—', result: '—' })
  })
})
```

- [ ] **Step 2: Run → FAIL** (module missing). RED.

- [ ] **Step 3: Implement** `lib/exams/marksheet.ts`:
```ts
export type SubjectDef = { id: string; name: string; max_marks: number; pass_marks: number; position: number }
export type MarkRow = { exam_subject_id: string; obtained_marks: number }

export function gradeFor(pct: number | null): string {
  if (pct === null) return '—'
  if (pct >= 90) return 'A'
  if (pct >= 75) return 'B'
  if (pct >= 60) return 'C'
  if (pct >= 40) return 'D'
  return 'F'
}

export type MarksheetRow = { id: string; name: string; max: number; pass_marks: number; obtained: number | null; passed: boolean }
export type Marksheet = {
  rows: MarksheetRow[]
  totalObtained: number; totalMax: number; pct: number | null; grade: string; result: string
}

/** Build a marksheet from snapshotted exam subjects + a student's marks. Pure.
 *  Mirrors the marksheet Edge Function. Unmarked subjects count as 0 toward totals, not passed. */
export function buildMarksheet(subjects: SubjectDef[], marks: MarkRow[]): Marksheet {
  const byId = new Map(marks.map((m) => [m.exam_subject_id, Number(m.obtained_marks)]))
  const rows: MarksheetRow[] = [...subjects].sort((a, b) => a.position - b.position).map((s) => {
    const obtained = byId.has(s.id) ? byId.get(s.id)! : null
    return { id: s.id, name: s.name, max: Number(s.max_marks), pass_marks: Number(s.pass_marks),
             obtained, passed: obtained !== null && obtained >= Number(s.pass_marks) }
  })
  const totalMax = rows.reduce((n, r) => n + r.max, 0)
  const totalObtained = rows.reduce((n, r) => n + (r.obtained ?? 0), 0)
  const pct = totalMax === 0 ? null : Math.round((totalObtained / totalMax) * 100)
  return { rows, totalObtained, totalMax, pct, grade: gradeFor(pct), result: pct === null ? '—' : pct >= 40 ? 'Pass' : 'Fail' }
}
```

- [ ] **Step 4: Run → PASS.** **Step 5: Commit**
```bash
git add lib/exams/marksheet.ts tests/unit/marksheet.test.ts
git commit -m "feat: marksheet builder helper (grades, pass/fail, totals) unit-tested"
```

---

## Task 6: `marksheet` Edge Function (pdf-lib)

**Files:** Create `supabase/functions/marksheet/index.ts`

- [ ] **Step 1: Write the function** `supabase/functions/marksheet/index.ts`:
```ts
// Supabase Edge Function (Deno). Renders a student's marksheet PDF for an exam, authorized by RLS.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { PDFDocument, StandardFonts, rgb } from 'npm:pdf-lib@1.17.1'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const grade = (p: number | null) => p === null ? '-' : p >= 90 ? 'A' : p >= 75 ? 'B' : p >= 60 ? 'C' : p >= 40 ? 'D' : 'F'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const { exam_id, student_id } = await req.json()
    if (!exam_id || !student_id) return j({ error: 'exam_id and student_id required' }, 400)

    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } })

    const { data: exam } = await db.from('exams').select('id, name, exam_date').eq('id', exam_id).maybeSingle()
    const { data: student } = await db.from('students').select('id, name, roll_no').eq('id', student_id).maybeSingle()
    if (!exam || !student) return j({ error: 'forbidden' }, 403)

    const { data: subs } = await db.from('exam_subjects')
      .select('id, name, max_marks, pass_marks, position').eq('exam_id', exam_id).order('position')
    const { data: marks } = await db.from('marks')
      .select('exam_subject_id, obtained_marks').eq('exam_id', exam_id).eq('student_id', student_id)

    const byId = new Map((marks ?? []).map((m: any) => [m.exam_subject_id, Number(m.obtained_marks)]))
    let totalMax = 0, totalObt = 0
    const rows = (subs ?? []).map((s: any) => {
      const obtained = byId.has(s.id) ? byId.get(s.id) : null
      totalMax += Number(s.max_marks); totalObt += obtained ?? 0
      return { name: s.name, max: Number(s.max_marks), pass: Number(s.pass_marks), obtained,
               passed: obtained !== null && obtained >= Number(s.pass_marks) }
    })
    const pct = totalMax === 0 ? null : Math.round((totalObt / totalMax) * 100)
    const result = pct === null ? '-' : pct >= 40 ? 'Pass' : 'Fail'

    const pdf = await PDFDocument.create()
    const page = pdf.addPage([595, 842])
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
    let y = 800
    const line = (t: string, f = font, size = 11) => { page.drawText(t, { x: 50, y, size, font: f, color: rgb(0, 0, 0) }); y -= size + 8 }
    line('Marksheet', bold, 18)
    line(`${exam.name}${exam.exam_date ? ` (${exam.exam_date})` : ''}`)
    line(`Student: ${student.name}${student.roll_no ? ` (Roll ${student.roll_no})` : ''}`)
    y -= 6
    line('Subject            Obtained / Max     Result', bold)
    for (const r of rows) {
      line(`${r.name.padEnd(18)} ${(r.obtained ?? '-')} / ${r.max}          ${r.passed ? 'Pass' : 'Fail'}`)
    }
    y -= 6
    line(`Total: ${totalObt} / ${totalMax}    Percentage: ${pct === null ? '-' : pct + '%'}    Grade: ${grade(pct)}`, bold)
    line(`Result: ${result}`, bold)

    const bytes = await pdf.save()
    return new Response(bytes, { status: 200, headers: { ...cors, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="marksheet-${student_id}.pdf"` } })
  } catch (e: any) { return j({ error: String(e?.message ?? e) }, 500) }
})
function j(b: unknown, s = 200) { return new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } }) }
```

- [ ] **Step 2: Serve + boot smoke** — background `npx supabase functions serve marksheet --no-verify-jwt`; then
`curl -s -o NUL -w "%{http_code}" -X POST http://127.0.0.1:54321/functions/v1/marksheet -H "Content-Type: application/json" -d "{}"`
Expected `400`. If `npm:pdf-lib@1.17.1` fails under Deno, try a nearby version or report BLOCKED (do not stub).

- [ ] **Step 3: Commit**
```bash
git add supabase/functions/marksheet/index.ts
git commit -m "feat: marksheet Edge Function (pdf-lib, RLS-authorized)"
```

---

## Task 7: Admin templates UI

**Files:** Create `app/dashboard/templates/page.tsx`, `app/dashboard/templates/template-form.tsx`; Modify `app/dashboard/page.tsx`

- [ ] **Step 1: Template form (client)** — `app/dashboard/templates/template-form.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Subj = { name: string; max: string; pass: string }

export function TemplateForm() {
  const router = useRouter()
  const supabase = createClient()
  const [name, setName] = useState('')
  const [subs, setSubs] = useState<Subj[]>([{ name: '', max: '100', pass: '33' }])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { data: tpl, error: te } = await supabase.from('marksheet_templates').insert({ name }).select('id').single()
    if (te) { setError(te.message); setBusy(false); return }
    const rows = subs.filter((s) => s.name.trim()).map((s, i) => ({
      template_id: tpl.id, name: s.name.trim(), max_marks: Number(s.max), pass_marks: Number(s.pass), position: i,
    }))
    if (rows.length) {
      const { error: se } = await supabase.from('template_subjects').insert(rows)
      if (se) { setError(se.message); setBusy(false); return }
    }
    setName(''); setSubs([{ name: '', max: '100', pass: '33' }]); setBusy(false); router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 560, margin: '1rem 0' }}>
      <input required placeholder="Template name (e.g. Term Exam)" value={name} onChange={(e) => setName(e.target.value)} />
      {subs.map((s, i) => (
        <div key={i} style={{ display: 'flex', gap: 6 }}>
          <input placeholder="Subject" value={s.name} onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, name: e.target.value } : v))} />
          <input type="number" placeholder="Max" value={s.max} onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, max: e.target.value } : v))} style={{ width: 70 }} />
          <input type="number" placeholder="Pass" value={s.pass} onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, pass: e.target.value } : v))} style={{ width: 70 }} />
        </div>
      ))}
      <div>
        <button type="button" onClick={() => setSubs((x) => [...x, { name: '', max: '100', pass: '33' }])}>+ subject</button>{' '}
        <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create template'}</button>
      </div>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
```

- [ ] **Step 2: Templates page (admin)** — `app/dashboard/templates/page.tsx`:
```tsx
import { redirect } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { TemplateForm } from './template-form'

export default async function TemplatesPage() {
  const profile = await requireProfile()
  if (profile.role !== 'admin') redirect('/dashboard')
  const supabase = await createClient()
  const { data: templates } = await supabase
    .from('marksheet_templates').select('id, name, template_subjects(name, max_marks, pass_marks)').order('created_at')

  return (
    <section>
      <h1>Marksheet templates</h1>
      <TemplateForm />
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(templates ?? []).map((t: any) => (
          <li key={t.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid #eee' }}>
            <strong>{t.name}</strong>: {(t.template_subjects ?? []).map((s: any) => `${s.name} (${s.max_marks}/${s.pass_marks})`).join(', ') || 'no subjects'}
          </li>
        ))}
        {(templates ?? []).length === 0 && <li>No templates yet.</li>}
      </ul>
    </section>
  )
}
```

- [ ] **Step 3: Dashboard link (admin)** — in `app/dashboard/page.tsx` add `{profile.role === 'admin' && <p><a href="/dashboard/templates">→ Marksheet templates</a></p>}`.

- [ ] **Step 4: Build** — `npm run build`. **Step 5: Commit**
```bash
git add app/dashboard/templates/page.tsx app/dashboard/templates/template-form.tsx app/dashboard/page.tsx
git commit -m "feat: admin marksheet templates UI"
```

---

## Task 8: Batch exams + marks grid UI

**Files:** Create `app/dashboard/batches/[batchId]/exams/page.tsx`, `.../exams/new-exam.tsx`, `.../exams/[examId]/page.tsx`, `.../exams/[examId]/marks-grid.tsx`, `app/dashboard/download-marksheet.tsx`; Modify `app/dashboard/batches/[batchId]/page.tsx`

- [ ] **Step 1: download-marksheet client** — `app/dashboard/download-marksheet.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function DownloadMarksheet({ examId, studentId }: { examId: string; studentId: string }) {
  const supabase = createClient()
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('marksheet', { body: { exam_id: examId, student_id: studentId } })
    setBusy(false)
    if (error) return
    const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: 'application/pdf' })
    const href = URL.createObjectURL(blob); const a = document.createElement('a')
    a.href = href; a.download = 'marksheet.pdf'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(href)
  }
  return <button onClick={go} disabled={busy}>{busy ? '…' : 'Marksheet'}</button>
}
```

- [ ] **Step 2: New-exam form** — `app/dashboard/batches/[batchId]/exams/new-exam.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function NewExam({ batchId, templates }: { batchId: string; templates: { id: string; name: string }[] }) {
  const router = useRouter(); const supabase = createClient()
  const [templateId, setTemplateId] = useState(''); const [name, setName] = useState(''); const [date, setDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null)
    const { error } = await supabase.rpc('create_exam', { p_template_id: templateId, p_batch_id: batchId, p_name: name, p_exam_date: date || null })
    if (error) { setError(error.message); return }
    setName(''); setDate(''); router.refresh()
  }
  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '1rem 0' }}>
      <select required value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
        <option value="">Template…</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <input required placeholder="Exam name" value={name} onChange={(e) => setName(e.target.value)} />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <button type="submit">Create exam</button>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
```

- [ ] **Step 3: Exams list page** — `app/dashboard/batches/[batchId]/exams/page.tsx`:
```tsx
import Link from 'next/link'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { NewExam } from './new-exam'

export default async function ExamsPage({ params }: { params: Promise<{ batchId: string }> }) {
  const profile = await requireProfile()
  const { batchId } = await params
  const supabase = await createClient()
  const { data: batch } = await supabase.from('batches').select('id, name').eq('id', batchId).maybeSingle()
  if (!batch) notFound()
  const { data: exams } = await supabase.from('exams').select('id, name, exam_date').eq('batch_id', batchId).order('created_at', { ascending: false })
  const { data: templates } = await supabase.from('marksheet_templates').select('id, name').order('name')
  const canManage = profile.role === 'admin' || profile.role === 'teacher'

  return (
    <section>
      <h1>Exams — {batch.name}</h1>
      {canManage && <NewExam batchId={batchId} templates={templates ?? []} />}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(exams ?? []).map((e) => (
          <li key={e.id} style={{ padding: '0.4rem 0', borderBottom: '1px solid #eee' }}>
            <Link href={`/dashboard/batches/${batchId}/exams/${e.id}`}>{e.name}{e.exam_date ? ` · ${e.exam_date}` : ''}</Link>
          </li>
        ))}
        {(exams ?? []).length === 0 && <li>No exams yet.</li>}
      </ul>
    </section>
  )
}
```

- [ ] **Step 4: Exam detail (marks grid) server page** — `app/dashboard/batches/[batchId]/exams/[examId]/page.tsx`:
```tsx
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { MarksGrid, type GridStudent, type GridSubject } from './marks-grid'

export default async function ExamDetail({ params }: { params: Promise<{ batchId: string; examId: string }> }) {
  await requireProfile()
  const { batchId, examId } = await params
  const supabase = await createClient()
  const { data: exam } = await supabase.from('exams').select('id, name, batch_id').eq('id', examId).maybeSingle()
  if (!exam) notFound()

  const { data: subjects } = await supabase.from('exam_subjects')
    .select('id, name, max_marks, pass_marks, position').eq('exam_id', examId).order('position')
  const { data: enr } = await supabase.from('enrollments').select('student:students(id, name, roll_no)').eq('batch_id', exam.batch_id)
  const students: GridStudent[] = (enr ?? []).map((e: any) => e.student).filter(Boolean)
  const { data: marks } = await supabase.from('marks').select('exam_subject_id, student_id, obtained_marks').eq('exam_id', examId)
  const initial: Record<string, number> = {}
  for (const m of marks ?? []) initial[`${(m as any).student_id}:${(m as any).exam_subject_id}`] = Number((m as any).obtained_marks)

  return (
    <section>
      <h1>{exam.name}</h1>
      <MarksGrid examId={examId} subjects={(subjects ?? []) as GridSubject[]} students={students} initial={initial} />
    </section>
  )
}
```

- [ ] **Step 5: Marks grid (client)** — `app/dashboard/batches/[batchId]/exams/[examId]/marks-grid.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { DownloadMarksheet } from '@/app/dashboard/download-marksheet'

export type GridSubject = { id: string; name: string; max_marks: number; pass_marks: number; position: number }
export type GridStudent = { id: string; name: string; roll_no: string | null }

export function MarksGrid(
  { examId, subjects, students, initial }:
  { examId: string; subjects: GridSubject[]; students: GridStudent[]; initial: Record<string, number> },
) {
  const router = useRouter(); const supabase = createClient()
  const [cells, setCells] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, String(v)])),
  )
  const [msg, setMsg] = useState<string | null>(null); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const key = (st: string, su: string) => `${st}:${su}`

  async function save() {
    setBusy(true); setError(null); setMsg(null)
    const rows = students.flatMap((st) => subjects.map((su) => {
      const v = cells[key(st.id, su.id)]
      return { student_id: st.id, exam_subject_id: su.id, obtained_marks: v === undefined || v === '' ? null : Number(v) }
    }))
    const { data, error } = await supabase.rpc('save_marks', { p_exam_id: examId, p_rows: rows })
    setBusy(false)
    if (error) { setError(error.message); return }
    const r = data as { saved: number; cleared: number; skipped: unknown[] }
    setMsg(`Saved ${r.saved}, cleared ${r.cleared}, skipped ${r.skipped.length}.`); router.refresh()
  }

  return (
    <div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th align="left">Student</th>{subjects.map((s) => <th key={s.id}>{s.name}<br /><small>/{s.max_marks}</small></th>)}<th /></tr></thead>
        <tbody>
          {students.map((st) => (
            <tr key={st.id} style={{ borderTop: '1px solid #eee' }}>
              <td>{st.name}</td>
              {subjects.map((su) => (
                <td key={su.id} align="center">
                  <input type="number" min="0" max={su.max_marks} style={{ width: 60 }}
                    value={cells[key(st.id, su.id)] ?? ''}
                    onChange={(e) => setCells((c) => ({ ...c, [key(st.id, su.id)]: e.target.value }))} />
                </td>
              ))}
              <td align="right"><DownloadMarksheet examId={examId} studentId={st.id} /></td>
            </tr>
          ))}
          {students.length === 0 && <tr><td colSpan={subjects.length + 2} style={{ color: '#666' }}>No students enrolled.</td></tr>}
        </tbody>
      </table>
      <p><button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save marks'}</button></p>
      {msg && <p style={{ color: 'green' }}>{msg}</p>}
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
    </div>
  )
}
```

- [ ] **Step 6: Link from batch detail** — in `app/dashboard/batches/[batchId]/page.tsx` nav `<p>`, add `<a href={`/dashboard/batches/${batch.id}/exams`}>Exams →</a>`.

- [ ] **Step 7: Build** — `npm run build`. **Step 8: Commit**
```bash
git add "app/dashboard/batches/[batchId]/exams" app/dashboard/download-marksheet.tsx "app/dashboard/batches/[batchId]/page.tsx"
git commit -m "feat: batch exams list + create + marks grid + marksheet download"
```

---

## Task 9: Portal marks view

**Files:** Create `app/dashboard/me/marks/page.tsx`; Modify `app/dashboard/page.tsx`

- [ ] **Step 1: Portal marks page** — `app/dashboard/me/marks/page.tsx`:
```tsx
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveMyStudents } from '@/lib/portal/my-students'
import { StudentSwitcher } from '../student-switcher'
import { buildMarksheet, type SubjectDef, type MarkRow } from '@/lib/exams/marksheet'
import { DownloadMarksheet } from '@/app/dashboard/download-marksheet'

export default async function MyMarksPage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  await requireProfile()
  const { studentId } = await searchParams
  const mine = await resolveMyStudents()
  if (mine.length === 0) return <section><h1>Marks</h1><p>No student linked to your account.</p></section>
  const current = mine.find((s) => s.id === studentId) ?? mine[0]

  const supabase = await createClient()
  // exams visible to this student (RLS: is_my_exam). Then per exam, subjects + this student's marks.
  const { data: marks } = await supabase.from('marks')
    .select('exam_id, exam_subject_id, obtained_marks').eq('student_id', current.id)
  const examIds = [...new Set((marks ?? []).map((m: any) => m.exam_id))]
  let exams: { id: string; name: string }[] = []
  let subjectsByExam: Record<string, SubjectDef[]> = {}
  if (examIds.length) {
    const { data: ex } = await supabase.from('exams').select('id, name').in('id', examIds)
    exams = (ex ?? []) as any
    const { data: subs } = await supabase.from('exam_subjects')
      .select('id, exam_id, name, max_marks, pass_marks, position').in('exam_id', examIds)
    for (const s of subs ?? []) (subjectsByExam[(s as any).exam_id] ??= []).push(s as any)
  }

  return (
    <section>
      <h1>Marks — {current.name}</h1>
      <StudentSwitcher students={mine} current={current.id} />
      {exams.length === 0 && <p>No results yet.</p>}
      {exams.map((e) => {
        const ms = buildMarksheet(subjectsByExam[e.id] ?? [],
          (marks ?? []).filter((m: any) => m.exam_id === e.id).map((m: any) => ({ exam_subject_id: m.exam_subject_id, obtained_marks: Number(m.obtained_marks) })) as MarkRow[])
        return (
          <div key={e.id} style={{ borderTop: '1px solid #eee', padding: '0.5rem 0' }}>
            <strong>{e.name}</strong> — {ms.totalObtained}/{ms.totalMax} · {ms.pct === null ? '—' : `${ms.pct}%`} · Grade {ms.grade} · {ms.result}{' '}
            <DownloadMarksheet examId={e.id} studentId={current.id} />
          </div>
        )
      })}
    </section>
  )
}
```

- [ ] **Step 2: Portal link** — in `app/dashboard/page.tsx`, within the parent/student block, add `<p><a href="/dashboard/me/marks">→ Marks</a></p>`.

- [ ] **Step 3: Build** — `npm run build`. **Step 4: Commit**
```bash
git add "app/dashboard/me/marks/page.tsx" app/dashboard/page.tsx
git commit -m "feat: portal marks view (results + marksheet download)"
```

---

## Task 10: E2E — template → exam → marks → student sees result

**Files:** Create `tests/e2e/exams.spec.ts`

- [ ] **Step 1: Write the e2e** `tests/e2e/exams.spec.ts`:
```ts
import { test, expect } from '@playwright/test'

const MAILPIT = 'http://127.0.0.1:54324'
async function latestOtp(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const list = await fetch(`${MAILPIT}/api/v1/messages?limit=50`).then((r) => r.json())
    const msg = (list.messages ?? []).find((m: any) => (m.To ?? []).some((t: any) => t.Address?.toLowerCase() === email.toLowerCase()))
    if (msg) { const full = await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`).then((r) => r.json())
      const m = `${full.Text ?? ''} ${full.HTML ?? ''}`.match(/\b(\d{6})\b/); if (m) return m[1] }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('OTP not found')
}
async function loginViaOtp(page: any, email: string) {
  await page.goto('/login'); await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByPlaceholder('6-digit code').fill(await latestOtp(email))
  await page.getByRole('button', { name: 'Verify' }).click()
}

test('admin builds template+exam+marks; student sees result', async ({ page, context }) => {
  test.setTimeout(120_000)
  const adminEmail = `exadmin_${Date.now()}@test.dev`
  const studentEmail = `exstud_${Date.now()}@test.dev`

  await loginViaOtp(page, adminEmail)
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Exams E2E')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  // batch + student
  await page.goto('/dashboard/batches')
  await page.getByPlaceholder('Batch name').fill('Grade 5'); await page.getByRole('button', { name: 'Add batch' }).click()
  await page.getByRole('link', { name: /Grade 5/ }).click()
  await page.getByPlaceholder('Student name').fill('Aarav'); await page.getByPlaceholder('Roll no').fill('1')
  await page.getByRole('button', { name: 'Add student' }).click()
  await expect(page.getByText('Aarav')).toBeVisible({ timeout: 10000 })

  // template
  await page.goto('/dashboard/templates')
  await page.getByPlaceholder('Template name (e.g. Term Exam)').fill('Term 1')
  await page.locator('input[placeholder="Subject"]').first().fill('Math')
  await page.getByRole('button', { name: 'Create template' }).click()
  await expect(page.getByText(/Term 1/)).toBeVisible({ timeout: 10000 })

  // exam from template + enter marks
  await page.goto('/dashboard/batches'); await page.getByRole('link', { name: /Grade 5/ }).click()
  await page.getByRole('link', { name: 'Exams →' }).click()
  await page.locator('select').first().selectOption({ label: 'Term 1' })
  await page.getByPlaceholder('Exam name').fill('Unit Test 1')
  await page.getByRole('button', { name: 'Create exam' }).click()
  await page.getByRole('link', { name: /Unit Test 1/ }).click()
  await page.locator('input[type=number]').first().fill('88')
  await page.getByRole('button', { name: 'Save marks' }).click()
  await expect(page.getByText(/Saved 1/)).toBeVisible({ timeout: 10000 })

  // provision a student login for Aarav
  await page.goto('/dashboard/students')
  await page.getByRole('button', { name: 'Add login' }).first().click()
  await page.getByPlaceholder('email').fill(studentEmail); await page.getByPlaceholder('name').fill('Aarav')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByText(/Login created for/)).toBeVisible({ timeout: 15000 })

  // student logs in, sees the result
  await context.clearCookies()
  await loginViaOtp(page, studentEmail)
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })
  await page.goto('/dashboard/me/marks')
  await expect(page.getByText(/Unit Test 1/)).toBeVisible({ timeout: 10000 })
  await expect(page.getByText(/88\/100/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Marksheet' }).first()).toBeVisible()
})
```

- [ ] **Step 2: Run** — `npm run test:e2e` (all specs pass). Use the click-and-verify retry pattern for hydration-racy clicks (template create, save marks, add login). The single subject "Math" defaults max 100 from the form. If selectors differ, adjust to rendered text.

- [ ] **Step 3: Commit**
```bash
git add tests/e2e/exams.spec.ts
git commit -m "test(e2e): template -> exam -> marks -> student sees result"
```

---

## Definition of Done

- [ ] `npm run test:db` green: exams schema, **RLS isolation** (staff-only templates, teacher-vs-teacher exams/marks, portal-only-own, no portal writes, cross-tenant zero), `create_exam` (snapshot + ownership), `save_marks` (upsert/clear/enrollment/over-max/ownership) — on top of all prior suites.
- [ ] `npm run test:unit` green (incl. `buildMarksheet`/`gradeFor`).
- [ ] `npm run test:e2e` passes the full flow (template → exam → marks → student result).
- [ ] `npm run build` succeeds; `marksheet` boots under `functions serve` (400 on missing ids).
- [ ] Admin templates; owning teachers create exams + enter marks; parents/students read their own results + download a marksheet PDF; no cross-tenant/cross-teacher/portal-write leakage.

## Notes / Reuse

- Migrations `0023-0026`, pgTAP tests `0021-0024`. 3rd Edge Function (`marksheet`). Helpers
  `teacher_owns_exam`/`is_my_exam` join the `SECURITY DEFINER` family.
- `create_exam`/`save_marks` mirror `create_batch`+`save_attendance`; snapshot keeps marksheets stable.
- `buildMarksheet` (lib) is the unit-tested mirror of the function's inline math.
- Carryover follow-ups (post-V1): result-published push to parents (reuse send-push); CI e2e;
  `next lint`; `middleware→proxy`; SW cache; `xlsx` advisory; same-tenant FK checks; git remote/backup.
```
