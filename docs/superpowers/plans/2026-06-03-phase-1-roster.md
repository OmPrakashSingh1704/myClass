# Phase 1 — Roster Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add batches, students, and enrollments with batch↔teacher ownership, idempotent Excel import/export, and the CRUD UI — all under database-enforced multi-tenant **and** teacher-ownership RLS.

**Architecture:** New Postgres tables reuse the Phase 0 pattern (`institute_id` + RLS keyed on `jwt_institute_id()`/`jwt_role()`), extended with `SECURITY DEFINER` ownership-check helpers (`teacher_owns_batch`, `teacher_can_access_student`) so policies don't recurse. Two `SECURITY DEFINER` RPCs (`create_batch`, `import_students`) handle atomic create-and-assign and idempotent upsert-and-enroll. The Next.js App Router UI reads via RLS-scoped queries and mutates via the browser client + RPCs. SheetJS handles Excel.

**Tech Stack:** Supabase Postgres + RLS, pgTAP, Next.js 16 App Router + TS, `@supabase/ssr`, `xlsx` (SheetJS), Vitest, Playwright.

---

## File Structure

```
supabase/migrations/
  0006_roster_schema.sql        batches, batch_teachers, students, enrollments + indexes/triggers/defaults
  0007_roster_rls.sql           ownership helper fns + RLS enable + policies (4 tables)
  0008_create_batch_rpc.sql     create_batch RPC
  0009_import_students_rpc.sql  import_students RPC
supabase/tests/
  0005_roster_schema.test.sql   schema/columns/uniques/FK-cascade/triggers
  0006_roster_rls.test.sql      cross-tenant + teacher-vs-teacher isolation matrix
  0007_create_batch.test.sql    RPC: creates batch, teacher auto-assigned, admin not
  0008_import_students.test.sql RPC: upsert by roll_no, enroll, skip invalid, non-owner rejected
lib/students/
  import.ts                     pure sheet-row → StudentRow mapping + TEMPLATE_HEADERS (unit-tested)
  excel.ts                      SheetJS template/parse/export (browser I/O, thin)
app/dashboard/
  page.tsx                      (modify) add a link to /dashboard/batches
  batches/page.tsx              batches list (server) + NewBatchForm
  batches/new-batch-form.tsx    client form -> create_batch RPC
  batches/[batchId]/page.tsx    batch detail (server): batch + roster fetch
  batches/[batchId]/roster.tsx  client: roster table, add/edit student, enroll/unenroll, import/export/template
tests/unit/import.test.ts       mapSheetRows behavior
tests/e2e/roster.spec.ts        teacher: create batch -> import -> roster -> re-import idempotent
```

---

## Task 1: Roster schema migration + pgTAP schema test

**Files:**
- Create: `supabase/migrations/0006_roster_schema.sql`
- Test: `supabase/tests/0005_roster_schema.test.sql`

- [ ] **Step 1: Write the failing schema test**

`supabase/tests/0005_roster_schema.test.sql`:
```sql
begin;
select plan(15);

select has_table('public', 'batches', 'batches table exists');
select has_table('public', 'batch_teachers', 'batch_teachers table exists');
select has_table('public', 'students', 'students table exists');
select has_table('public', 'enrollments', 'enrollments table exists');

select col_is_fk('public', 'batches', 'institute_id', 'batches.institute_id FK');
select col_is_fk('public', 'batch_teachers', 'batch_id', 'batch_teachers.batch_id FK');
select col_is_fk('public', 'enrollments', 'student_id', 'enrollments.student_id FK');

-- M:N uniqueness
select is(
  (select count(*)::int from pg_indexes
     where schemaname='public' and tablename='batch_teachers' and indexdef ilike '%unique%(batch_id, teacher_id)%'
        or (tablename='batch_teachers' and indexdef ilike '%unique%batch_id%teacher_id%')),
  1, 'batch_teachers unique(batch_id,teacher_id)');
select is(
  (select count(*)::int from pg_indexes
     where schemaname='public' and tablename='enrollments' and indexdef ilike '%unique%student_id%batch_id%'),
  1, 'enrollments unique(student_id,batch_id)');

-- partial unique index for the upsert key
select is(
  (select count(*)::int from pg_indexes
     where schemaname='public' and tablename='students'
       and indexdef ilike '%unique%(institute_id, roll_no)%' and indexdef ilike '%where (roll_no is not null)%'),
  1, 'students partial unique(institute_id, roll_no) where roll_no not null');

-- FK cascade on enrollments -> students/batches
select is((select confdeltype::text from pg_constraint where conname='enrollments_student_id_fkey'), 'c',
  'enrollments.student_id ON DELETE CASCADE');
select is((select confdeltype::text from pg_constraint where conname='enrollments_batch_id_fkey'), 'c',
  'enrollments.batch_id ON DELETE CASCADE');

-- updated_at triggers on the mutable tables
select has_trigger('public', 'batches', 'batches_set_updated_at', 'batches updated_at trigger');
select has_trigger('public', 'students', 'students_set_updated_at', 'students updated_at trigger');

-- institute_id default uses the jwt helper (so client inserts need not pass it)
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='batches' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'batches.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — roster tables don't exist.

- [ ] **Step 3: Write the schema migration**

`supabase/migrations/0006_roster_schema.sql`:
```sql
-- BATCHES
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  name text not null,
  subject text,
  schedule text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index batches_institute_id_idx on public.batches(institute_id);
create trigger batches_set_updated_at before update on public.batches
  for each row execute function public.set_updated_at();

-- BATCH ↔ TEACHER ASSIGNMENT (ownership)
create table public.batch_teachers (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (batch_id, teacher_id)
);
create index batch_teachers_teacher_id_idx on public.batch_teachers(teacher_id);
create index batch_teachers_batch_id_idx on public.batch_teachers(batch_id);

-- STUDENTS
create table public.students (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  name text not null,
  roll_no text,
  parent_name text,
  father_phone text,
  mother_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index students_institute_id_idx on public.students(institute_id);
create unique index students_institute_roll_uniq
  on public.students(institute_id, roll_no) where roll_no is not null;
create trigger students_set_updated_at before update on public.students
  for each row execute function public.set_updated_at();

-- ENROLLMENTS (student ↔ batch)
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (student_id, batch_id)
);
create index enrollments_batch_id_idx on public.enrollments(batch_id);
create index enrollments_student_id_idx on public.enrollments(student_id);
```

- [ ] **Step 4: Apply and run**

Run: `npm run db:reset; npm run test:db`
Expected: PASS — all suites green (Phase 0's 28 + this file's 16).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0006_roster_schema.sql supabase/tests/0005_roster_schema.test.sql
git commit -m "feat(db): roster schema (batches, batch_teachers, students, enrollments)"
```

---

## Task 2: Ownership helpers + RLS policies + isolation tests (security backbone)

**Files:**
- Create: `supabase/migrations/0007_roster_rls.sql`
- Test: `supabase/tests/0006_roster_rls.test.sql`

- [ ] **Step 1: Write the failing isolation test**

`supabase/tests/0006_roster_rls.test.sql`:
```sql
begin;
select plan(14);

-- Two institutes
insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-000000000001', 'Inst A'),
  ('b0000000-0000-0000-0000-000000000002', 'Inst B');
-- Users: admin + two teachers in A; admin in B
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000aa', 'admin-a@t.dev'),
  ('a0000000-0000-0000-0000-0000000000t1', 'teacher1-a@t.dev'),
  ('a0000000-0000-0000-0000-0000000000t2', 'teacher2-a@t.dev'),
  ('b0000000-0000-0000-0000-0000000000bb', 'admin-b@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-0000000000aa', 'a0000000-0000-0000-0000-000000000001', 'admin'),
  ('a0000000-0000-0000-0000-0000000000t1', 'a0000000-0000-0000-0000-000000000001', 'teacher'),
  ('a0000000-0000-0000-0000-0000000000t2', 'a0000000-0000-0000-0000-000000000001', 'teacher'),
  ('b0000000-0000-0000-0000-0000000000bb', 'b0000000-0000-0000-0000-000000000002', 'admin');
-- Batch X owned by T1, Batch Y owned by T2 (seed as superuser)
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000bx', 'a0000000-0000-0000-0000-000000000001', 'Batch X'),
  ('00000000-0000-0000-0000-0000000000by', 'a0000000-0000-0000-0000-000000000001', 'Batch Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000bx', 'a0000000-0000-0000-0000-0000000000t1'),
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000by', 'a0000000-0000-0000-0000-0000000000t2');
-- Students: S1 in X, S2 in Y
insert into public.students (id, institute_id, name, roll_no) values
  ('00000000-0000-0000-0000-0000000000s1', 'a0000000-0000-0000-0000-000000000001', 'S One', 'R1'),
  ('00000000-0000-0000-0000-0000000000s2', 'a0000000-0000-0000-0000-000000000001', 'S Two', 'R2');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000s1', '00000000-0000-0000-0000-0000000000bx'),
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000s2', '00000000-0000-0000-0000-0000000000by');

-- helper to act as a user
create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'institute_id', inst, 'user_role', role)::text, true);
end $$;

-- Teacher T1 sees only Batch X
select pg_temp.act('a0000000-0000-0000-0000-0000000000t1','a0000000-0000-0000-0000-000000000001','teacher');
select is((select count(*)::int from public.batches), 1, 'T1 sees only their batch');
select is((select name from public.batches), 'Batch X', 'T1 sees Batch X');
-- T1 sees only S1
select is((select count(*)::int from public.students), 1, 'T1 sees only their student');
select is((select name from public.students), 'S One', 'T1 sees S One');
-- T1 cannot update Batch Y (0 rows affected)
select is(
  (with u as (update public.batches set subject='hack' where id='00000000-0000-0000-0000-0000000000by' returning 1)
   select count(*)::int from u), 0, 'T1 cannot update Batch Y');
-- T1 cannot delete S2 (0 rows)
select is(
  (with d as (delete from public.students where id='00000000-0000-0000-0000-0000000000s2' returning 1)
   select count(*)::int from d), 0, 'T1 cannot delete S2');
-- T1 cannot enroll a student into Batch Y (with check fails)
select throws_ok(
  $i$ insert into public.enrollments (student_id, batch_id)
      values ('00000000-0000-0000-0000-0000000000s1','00000000-0000-0000-0000-0000000000by') $i$,
  '42501', null, 'T1 cannot enroll into Batch Y');
-- T1 cannot assign another teacher (self-assign only)
select throws_ok(
  $i$ insert into public.batch_teachers (batch_id, teacher_id)
      values ('00000000-0000-0000-0000-0000000000bx','a0000000-0000-0000-0000-0000000000t2') $i$,
  '42501', null, 'T1 cannot assign T2');
-- regression: a teacher cannot self-assign onto another teacher's batch (ownership takeover)
select throws_ok(
  $i$ insert into public.batch_teachers (batch_id, teacher_id)
      values ('00000000-0000-0000-0000-0000000000by','a0000000-0000-0000-0000-0000000000t1') $i$,
  '42501', null, 'T1 cannot self-assign onto Batch Y');
-- T1 CAN enroll S1 into their own batch X (idempotent: row already exists -> still allowed by policy; use a fresh student)
insert into public.students (id, institute_id, name, roll_no) values
  ('00000000-0000-0000-0000-0000000000s3', 'a0000000-0000-0000-0000-000000000001', 'S Three', 'R3');
select lives_ok(
  $i$ insert into public.enrollments (student_id, batch_id)
      values ('00000000-0000-0000-0000-0000000000s3','00000000-0000-0000-0000-0000000000bx') $i$,
  'T1 can enroll into their own batch');

-- Admin A sees both batches and both (original) students
select pg_temp.act('a0000000-0000-0000-0000-0000000000aa','a0000000-0000-0000-0000-000000000001','admin');
select is((select count(*)::int from public.batches), 2, 'Admin A sees all batches');
select cmp_ok((select count(*)::int from public.students), '>=', 2, 'Admin A sees all students');

-- Admin B (other tenant) sees none of A's data
select pg_temp.act('b0000000-0000-0000-0000-0000000000bb','b0000000-0000-0000-0000-000000000002','admin');
select is((select count(*)::int from public.batches), 0, 'Admin B sees no A batches (cross-tenant)');
select is((select count(*)::int from public.students), 0, 'Admin B sees no A students (cross-tenant)');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — RLS not enabled yet (T1 sees both batches; cross-tenant leaks).

- [ ] **Step 3: Write the RLS migration**

`supabase/migrations/0007_roster_rls.sql`:
```sql
-- Ownership helpers. SECURITY DEFINER so they evaluate against raw tables and do NOT
-- recurse into the policies of batch_teachers/enrollments. They are scoped to the caller
-- via auth.uid(), so they cannot leak other users' data.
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

-- STUDENTS (teacher creation goes through import_students RPC; no direct teacher insert)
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
```

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run db:reset; npm run test:db`
Expected: PASS — 14/14 here, all suites green.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0007_roster_rls.sql supabase/tests/0006_roster_rls.test.sql
git commit -m "feat(db): roster RLS with teacher-ownership isolation tests"
```

---

## Task 3: `create_batch` RPC + test

**Files:**
- Create: `supabase/migrations/0008_create_batch_rpc.sql`
- Test: `supabase/tests/0007_create_batch.test.sql`

- [ ] **Step 1: Write the failing test**

`supabase/tests/0007_create_batch.test.sql`:
```sql
begin;
select plan(4);

insert into public.institutes (id, name) values ('c0000000-0000-0000-0000-000000000001', 'Inst C');
insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-0000000000c1', 'tc@t.dev'),
  ('c0000000-0000-0000-0000-0000000000aa', 'ac@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('c0000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', 'teacher'),
  ('c0000000-0000-0000-0000-0000000000aa', 'c0000000-0000-0000-0000-000000000001', 'admin');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

-- Teacher creates a batch
select pg_temp.act('c0000000-0000-0000-0000-0000000000c1','c0000000-0000-0000-0000-000000000001','teacher');
select lives_ok($r$ select public.create_batch('Algebra','Math','Mon 5pm') $r$, 'teacher can create a batch');
-- Teacher is auto-assigned to the batch they created (they can now see it)
select is((select count(*)::int from public.batches where name='Algebra'), 1, 'teacher sees their new batch');
select is(
  (select count(*)::int from public.batch_teachers bt join public.batches b on b.id=bt.batch_id
     where b.name='Algebra' and bt.teacher_id='c0000000-0000-0000-0000-0000000000c1'),
  1, 'teacher auto-assigned to their batch');

-- Admin creates a batch but is NOT auto-assigned (no batch_teachers row)
select pg_temp.act('c0000000-0000-0000-0000-0000000000aa','c0000000-0000-0000-0000-000000000001','admin');
select public.create_batch('Geometry','Math',null);
select is(
  (select count(*)::int from public.batch_teachers bt join public.batches b on b.id=bt.batch_id
     where b.name='Geometry'),
  0, 'admin-created batch has no auto-assignment');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — `create_batch` does not exist.

- [ ] **Step 3: Write the RPC**

`supabase/migrations/0008_create_batch_rpc.sql`:
```sql
create or replace function public.create_batch(
  p_name text,
  p_subject text default null,
  p_schedule text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  inst uuid;
  caller_role text;
  new_batch_id uuid;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, caller_role from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;
  if caller_role not in ('admin','teacher') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_name is null or btrim(p_name) = '' then raise exception 'name required' using errcode = '22023'; end if;

  insert into public.batches (institute_id, name, subject, schedule, created_by)
  values (inst, btrim(p_name), nullif(btrim(coalesce(p_subject,'')),''), nullif(btrim(coalesce(p_schedule,'')),''), caller)
  returning id into new_batch_id;

  if caller_role = 'teacher' then
    insert into public.batch_teachers (institute_id, batch_id, teacher_id)
    values (inst, new_batch_id, caller);
  end if;

  return new_batch_id;
end $$;

revoke all on function public.create_batch(text, text, text) from public;
grant execute on function public.create_batch(text, text, text) to authenticated;
```

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run db:reset; npm run test:db`
Expected: PASS — 4/4 here, all suites green.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0008_create_batch_rpc.sql supabase/tests/0007_create_batch.test.sql
git commit -m "feat(db): create_batch RPC (atomic create + teacher self-assign)"
```

---

## Task 4: `import_students` RPC + test

**Files:**
- Create: `supabase/migrations/0009_import_students_rpc.sql`
- Test: `supabase/tests/0008_import_students.test.sql`

- [ ] **Step 1: Write the failing test**

`supabase/tests/0008_import_students.test.sql`:
```sql
begin;
select plan(11);

insert into public.institutes (id, name) values ('d0000000-0000-0000-0000-000000000001', 'Inst D');
insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-0000000000a1', 'td@t.dev'),
  ('d0000000-0000-0000-0000-0000000000a2', 'td2@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('d0000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001', 'teacher'),
  ('d0000000-0000-0000-0000-0000000000a2', 'd0000000-0000-0000-0000-000000000001', 'teacher');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000d1', 'd0000000-0000-0000-0000-000000000001', 'D Batch'),
  ('00000000-0000-0000-0000-0000000000d2', 'd0000000-0000-0000-0000-000000000001', 'D Batch 2');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d1', 'd0000000-0000-0000-0000-0000000000a1'),
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d2', 'd0000000-0000-0000-0000-0000000000a2');
-- A student that belongs to teacher a2's batch only (T1 must not be able to hijack it)
insert into public.students (id, institute_id, name, roll_no) values
  ('00000000-0000-0000-0000-0000000000fe', 'd0000000-0000-0000-0000-000000000001', 'Secret Student', 'SECRET1');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000fe', '00000000-0000-0000-0000-0000000000d2');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('d0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-000000000001','teacher');

-- First import: 2 valid rows + 1 missing-name row
select is(
  public.import_students('00000000-0000-0000-0000-0000000000d1', $j$[
    {"name":"Asha","roll_no":"1","father_phone":"111"},
    {"name":"Ben","roll_no":"2"},
    {"name":"  ","roll_no":"3"}
  ]$j$::jsonb) ->> 'created', '2', 'first import creates 2 students');

select is((select count(*)::int from public.enrollments
  where batch_id='00000000-0000-0000-0000-0000000000d1'), 2, '2 students enrolled');

-- Skipped row reported
select is(
  jsonb_array_length(
    public.import_students('00000000-0000-0000-0000-0000000000d1', $j$[{"name":"","roll_no":"9"}]$j$::jsonb) -> 'skipped'),
  1, 'invalid row is skipped & reported');

-- Re-import with same roll_no updates (not duplicates) and updates fields
select is(
  public.import_students('00000000-0000-0000-0000-0000000000d1', $j$[
    {"name":"Asha Updated","roll_no":"1","father_phone":"999"}
  ]$j$::jsonb) ->> 'updated', '1', 're-import updates by roll_no');
select is((select name from public.students where institute_id='d0000000-0000-0000-0000-000000000001' and roll_no='1'),
  'Asha Updated', 'student row updated in place');
select is((select count(*)::int from public.students where institute_id='d0000000-0000-0000-0000-000000000001' and roll_no='1'),
  1, 'no duplicate created on re-import');

-- B: a sparse re-import (no father_phone) must NOT wipe the existing value
select public.import_students('00000000-0000-0000-0000-0000000000d1',
  $j$[{"name":"Asha","roll_no":"1"}]$j$::jsonb);
select is((select father_phone from public.students
  where institute_id='d0000000-0000-0000-0000-000000000001' and roll_no='1'),
  '999', 'sparse re-import preserves existing father_phone (coalesce)');

-- A: T1 (owns d1) cannot hijack teacher a2's student via a colliding roll_no
select is(
  jsonb_array_length(
    public.import_students('00000000-0000-0000-0000-0000000000d1',
      $j$[{"name":"Hijack","roll_no":"SECRET1"}]$j$::jsonb) -> 'skipped'),
  1, 'colliding roll_no of another teacher''s student is skipped');
select is((select name from public.students where roll_no='SECRET1'), 'Secret Student',
  'the other teacher''s student was NOT renamed');
select is((select count(*)::int from public.enrollments
  where student_id='00000000-0000-0000-0000-0000000000fe'
    and batch_id='00000000-0000-0000-0000-0000000000d1'), 0,
  'the other teacher''s student was NOT pulled into T1''s batch');

-- A teacher who does NOT own the batch is rejected
select pg_temp.act('d0000000-0000-0000-0000-0000000000a2','d0000000-0000-0000-0000-000000000001','teacher');
select throws_ok(
  $r$ select public.import_students('00000000-0000-0000-0000-0000000000d1', $j$[{"name":"X"}]$j$::jsonb) $r$,
  '42501', null, 'non-owner teacher cannot import into the batch');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — `import_students` does not exist.

- [ ] **Step 3: Write the RPC**

`supabase/migrations/0009_import_students_rpc.sql`:
```sql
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
```

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run db:reset; npm run test:db`
Expected: PASS — 7/7 here, all suites green.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0009_import_students_rpc.sql supabase/tests/0008_import_students.test.sql
git commit -m "feat(db): import_students RPC (idempotent upsert + enroll + ownership guard)"
```

---

## Task 5: Import row-mapping helper (TDD)

**Files:**
- Create: `lib/students/import.ts`
- Test: `tests/unit/import.test.ts`

- [ ] **Step 1: Write the failing unit test**

`tests/unit/import.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { mapSheetRows, TEMPLATE_HEADERS } from '@/lib/students/import'

describe('mapSheetRows', () => {
  it('maps known headers (case/spacing-insensitive) to StudentRow fields', () => {
    const rows = mapSheetRows([
      { Name: 'Asha', 'Roll No': '12', 'Father Phone': '999', mother: '888', parent: 'P' },
    ])
    expect(rows[0]).toEqual({
      name: 'Asha', roll_no: '12', parent_name: 'P', father_phone: '999', mother_phone: '888',
    })
  })

  it('trims values and converts blanks to null (name stays a string)', () => {
    const rows = mapSheetRows([{ name: '  Ben  ', roll_no: '   ', father_phone: '' }])
    expect(rows[0]).toEqual({
      name: 'Ben', roll_no: null, parent_name: null, father_phone: null, mother_phone: null,
    })
  })

  it('ignores unknown columns', () => {
    const rows = mapSheetRows([{ name: 'Cy', nickname: 'CC' }])
    expect(rows[0]).toEqual({
      name: 'Cy', roll_no: null, parent_name: null, father_phone: null, mother_phone: null,
    })
  })

  it('exposes the canonical template headers', () => {
    expect(TEMPLATE_HEADERS).toEqual(['name', 'roll_no', 'parent_name', 'father_phone', 'mother_phone'])
  })
})
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:unit`
Expected: FAIL — `@/lib/students/import` not found.

- [ ] **Step 3: Implement the helper**

`lib/students/import.ts`:
```ts
export type StudentRow = {
  name: string
  roll_no: string | null
  parent_name: string | null
  father_phone: string | null
  mother_phone: string | null
}

export const TEMPLATE_HEADERS = ['name', 'roll_no', 'parent_name', 'father_phone', 'mother_phone'] as const

const HEADER_ALIASES: Record<string, keyof StudentRow> = {
  name: 'name', 'student name': 'name', 'student': 'name',
  roll_no: 'roll_no', roll: 'roll_no', 'roll no': 'roll_no', 'roll number': 'roll_no',
  parent_name: 'parent_name', parent: 'parent_name', "parent name": 'parent_name',
  father_phone: 'father_phone', father: 'father_phone', "father phone": 'father_phone',
  mother_phone: 'mother_phone', mother: 'mother_phone', "mother phone": 'mother_phone',
}

const clean = (v: unknown): string | null => {
  const s = v == null ? '' : String(v).trim()
  return s === '' ? null : s
}

/** Map raw sheet row objects (arbitrary header casing/spacing) to StudentRow shape. Pure. */
export function mapSheetRows(raw: Record<string, unknown>[]): StudentRow[] {
  return raw.map((r) => {
    const out: StudentRow = {
      name: '', roll_no: null, parent_name: null, father_phone: null, mother_phone: null,
    }
    for (const [key, val] of Object.entries(r)) {
      const field = HEADER_ALIASES[key.trim().toLowerCase()]
      if (!field) continue
      const c = clean(val)
      if (field === 'name') out.name = c ?? ''
      else out[field] = c
    }
    return out
  })
}
```

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run test:unit`
Expected: PASS — all unit tests (Phase 0's 3 + these 4).

- [ ] **Step 5: Commit**

```bash
git add lib/students/import.ts tests/unit/import.test.ts
git commit -m "feat: student import row-mapping helper (unit-tested)"
```

---

## Task 6: Excel helpers (template / parse / export)

**Files:**
- Create: `lib/students/excel.ts`
- Modify: `package.json` (add `xlsx`)

- [ ] **Step 1: Install SheetJS**

Run: `npm install xlsx`
Expected: `xlsx` added to dependencies.

- [ ] **Step 2: Implement the Excel helpers**

`lib/students/excel.ts`:
```ts
import * as XLSX from 'xlsx'
import { TEMPLATE_HEADERS, mapSheetRows, type StudentRow } from '@/lib/students/import'

/** Trigger a browser download of a blank import template (header row only). */
export function downloadTemplate(filename = 'students-template.xlsx'): void {
  const ws = XLSX.utils.aoa_to_sheet([[...TEMPLATE_HEADERS]])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Students')
  XLSX.writeFile(wb, filename)
}

/** Parse an uploaded .xlsx/.csv File into normalized StudentRow[]. */
export async function parseStudentFile(file: File): Promise<StudentRow[]> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) return []
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
  return mapSheetRows(raw)
}

/** Export a roster to an .xlsx download, using the import column order (round-trippable). */
export function exportRoster(students: StudentRow[], filename = 'roster.xlsx'): void {
  const rows = students.map((s) => ({
    name: s.name, roll_no: s.roll_no ?? '', parent_name: s.parent_name ?? '',
    father_phone: s.father_phone ?? '', mother_phone: s.mother_phone ?? '',
  }))
  const ws = XLSX.utils.json_to_sheet(rows, { header: [...TEMPLATE_HEADERS] })
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Roster')
  XLSX.writeFile(wb, filename)
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add lib/students/excel.ts package.json package-lock.json
git commit -m "feat: SheetJS excel helpers (template, parse, export)"
```

---

## Task 7: Batches list page + New Batch form

**Files:**
- Create: `app/dashboard/batches/page.tsx`, `app/dashboard/batches/new-batch-form.tsx`
- Modify: `app/dashboard/page.tsx`

- [ ] **Step 1: New Batch client form**

`app/dashboard/batches/new-batch-form.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function NewBatchForm() {
  const router = useRouter()
  const supabase = createClient()
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [schedule, setSchedule] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.rpc('create_batch', {
      p_name: name, p_subject: subject || null, p_schedule: schedule || null,
    })
    setBusy(false)
    if (error) { setError(error.message); return }
    setName(''); setSubject(''); setSchedule('')
    router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '1rem 0' }}>
      <input required placeholder="Batch name" value={name} onChange={(e) => setName(e.target.value)} />
      <input placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
      <input placeholder="Schedule" value={schedule} onChange={(e) => setSchedule(e.target.value)} />
      <button type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add batch'}</button>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
```

- [ ] **Step 2: Batches list server page**

`app/dashboard/batches/page.tsx`:
```tsx
import Link from 'next/link'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { NewBatchForm } from './new-batch-form'

export default async function BatchesPage() {
  await requireProfile()
  const supabase = await createClient()
  const { data: batches } = await supabase
    .from('batches')
    .select('id, name, subject, schedule')
    .order('created_at', { ascending: false })

  return (
    <section>
      <h1>Batches</h1>
      <NewBatchForm />
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(batches ?? []).map((b) => (
          <li key={b.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid #eee' }}>
            <Link href={`/dashboard/batches/${b.id}`}>
              <strong>{b.name}</strong>{b.subject ? ` · ${b.subject}` : ''}{b.schedule ? ` · ${b.schedule}` : ''}
            </Link>
          </li>
        ))}
        {(batches ?? []).length === 0 && <li>No batches yet. Add one above.</li>}
      </ul>
    </section>
  )
}
```

- [ ] **Step 3: Link from the dashboard**

In `app/dashboard/page.tsx`, add a link to batches. Insert after the greeting `<p>`:
```tsx
      <p><a href="/dashboard/batches">→ Manage batches &amp; students</a></p>
```

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: success.

- [ ] **Step 5: Commit**

```bash
git add app/dashboard/batches/page.tsx app/dashboard/batches/new-batch-form.tsx app/dashboard/page.tsx
git commit -m "feat: batches list + create batch UI"
```

---

## Task 8: Batch detail + roster management UI

**Files:**
- Create: `app/dashboard/batches/[batchId]/page.tsx`, `app/dashboard/batches/[batchId]/roster.tsx`

- [ ] **Step 1: Batch detail server page (fetch batch + roster)**

`app/dashboard/batches/[batchId]/page.tsx`:
```tsx
import { notFound } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { Roster, type RosterStudent } from './roster'

export default async function BatchDetailPage({ params }: { params: Promise<{ batchId: string }> }) {
  await requireProfile()
  const { batchId } = await params
  const supabase = await createClient()

  const { data: batch } = await supabase
    .from('batches').select('id, name, subject, schedule').eq('id', batchId).maybeSingle()
  if (!batch) notFound()

  const { data: enrollments } = await supabase
    .from('enrollments')
    .select('student:students(id, name, roll_no, parent_name, father_phone, mother_phone)')
    .eq('batch_id', batchId)
  const students: RosterStudent[] = (enrollments ?? [])
    .map((e: any) => e.student)
    .filter(Boolean)

  return (
    <section>
      <h1>{batch.name}</h1>
      <p style={{ color: '#666' }}>{batch.subject}{batch.schedule ? ` · ${batch.schedule}` : ''}</p>
      <Roster batchId={batch.id} batchName={batch.name} initialStudents={students} />
    </section>
  )
}
```

- [ ] **Step 2: Roster client component (add/edit/remove + import/export/template)**

`app/dashboard/batches/[batchId]/roster.tsx`:
```tsx
'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { downloadTemplate, parseStudentFile, exportRoster } from '@/lib/students/excel'
import type { StudentRow } from '@/lib/students/import'

export type RosterStudent = {
  id: string
  name: string
  roll_no: string | null
  parent_name: string | null
  father_phone: string | null
  mother_phone: string | null
}

type FormState = { name: string; roll_no: string; parent_name: string; father_phone: string; mother_phone: string }
const EMPTY_FORM: FormState = { name: '', roll_no: '', parent_name: '', father_phone: '', mother_phone: '' }
const orNull = (s: string) => (s.trim() === '' ? null : s.trim())

export function Roster(
  { batchId, batchName, initialStudents }:
  { batchId: string; batchName: string; initialStudents: RosterStudent[] },
) {
  const router = useRouter()
  const supabase = createClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))
  const startEdit = (s: RosterStudent) => {
    setEditingId(s.id)
    setForm({
      name: s.name, roll_no: s.roll_no ?? '', parent_name: s.parent_name ?? '',
      father_phone: s.father_phone ?? '', mother_phone: s.mother_phone ?? '',
    })
  }
  const cancelEdit = () => { setEditingId(null); setForm(EMPTY_FORM) }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setMsg(null)
    if (editingId) {
      // Edit: direct update (RLS permits — the student is enrolled in this teacher's batch).
      const { error } = await supabase.from('students').update({
        name: form.name, roll_no: orNull(form.roll_no), parent_name: orNull(form.parent_name),
        father_phone: orNull(form.father_phone), mother_phone: orNull(form.mother_phone),
      }).eq('id', editingId)
      if (error) { setError(error.message); return }
      cancelEdit(); router.refresh()
    } else {
      // Add: single-row import (atomic create + enroll, immediately RLS-visible).
      const row: StudentRow = {
        name: form.name, roll_no: orNull(form.roll_no), parent_name: orNull(form.parent_name),
        father_phone: orNull(form.father_phone), mother_phone: orNull(form.mother_phone),
      }
      const { error } = await supabase.rpc('import_students', { p_batch_id: batchId, p_rows: [row] })
      if (error) { setError(error.message); return }
      setForm(EMPTY_FORM); router.refresh()
    }
  }

  async function removeStudent(studentId: string) {
    setError(null)
    const { error } = await supabase.from('enrollments').delete()
      .eq('batch_id', batchId).eq('student_id', studentId)
    if (error) { setError(error.message); return }
    router.refresh()
  }

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null); setMsg(null)
    try {
      const rows = await parseStudentFile(file)
      const { data, error } = await supabase.rpc('import_students', { p_batch_id: batchId, p_rows: rows })
      if (error) { setError(error.message); return }
      const r = data as { created: number; updated: number; enrolled: number; skipped: unknown[] }
      setMsg(`Imported: ${r.created} created, ${r.updated} updated, ${r.enrolled} newly enrolled, ${r.skipped.length} skipped.`)
      router.refresh()
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, margin: '1rem 0', flexWrap: 'wrap' }}>
        <button onClick={() => downloadTemplate()}>Download template</button>
        <button onClick={() => fileRef.current?.click()}>Import Excel</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={onImport} />
        <button onClick={() => exportRoster(initialStudents, `${batchName}-roster.xlsx`)}>Export Excel</button>
      </div>

      <form onSubmit={submit} style={{ display: 'flex', gap: 8, margin: '1rem 0', flexWrap: 'wrap' }}>
        <input required placeholder="Student name" value={form.name} onChange={set('name')} />
        <input placeholder="Roll no" value={form.roll_no} onChange={set('roll_no')} />
        <input placeholder="Parent name" value={form.parent_name} onChange={set('parent_name')} />
        <input placeholder="Father phone" value={form.father_phone} onChange={set('father_phone')} />
        <input placeholder="Mother phone" value={form.mother_phone} onChange={set('mother_phone')} />
        <button type="submit">{editingId ? 'Save' : 'Add student'}</button>
        {editingId && <button type="button" onClick={cancelEdit}>Cancel</button>}
      </form>

      {msg && <p style={{ color: 'green' }}>{msg}</p>}
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}

      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr><th align="left">Name</th><th align="left">Roll</th><th align="left">Father</th><th align="left">Mother</th><th /></tr>
        </thead>
        <tbody>
          {initialStudents.map((s) => (
            <tr key={s.id} style={{ borderTop: '1px solid #eee' }}>
              <td>{s.name}</td><td>{s.roll_no}</td><td>{s.father_phone}</td><td>{s.mother_phone}</td>
              <td align="right">
                <button onClick={() => startEdit(s)}>Edit</button>{' '}
                <button onClick={() => removeStudent(s.id)}>Remove</button>
              </td>
            </tr>
          ))}
          {initialStudents.length === 0 && (
            <tr><td colSpan={5} style={{ padding: '0.5rem 0', color: '#666' }}>No students yet.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
```

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: success.

- [ ] **Step 4: Commit**

```bash
git add "app/dashboard/batches/[batchId]/page.tsx" "app/dashboard/batches/[batchId]/roster.tsx"
git commit -m "feat: batch detail + roster management (add/edit/remove/import/export)"
```

---

## Task 9: E2E — create batch → import → re-import idempotent

**Files:**
- Create: `tests/e2e/roster.spec.ts`

- [ ] **Step 1: Write the e2e test**

This reuses the OTP+onboarding flow from `tests/e2e/onboarding.spec.ts` (the user becomes an admin). It then creates a batch and imports students by driving the `import_students` RPC through the UI. Because file-upload of a generated `.xlsx` through the hidden input is awkward to assert, the import step builds rows and calls the RPC via the page's Supabase client using `page.evaluate` is NOT available (no exposed client); instead we exercise the **Add student** path (which uses the same RPC) plus a direct file upload using Playwright's `setInputFiles` with a generated CSV.

`tests/e2e/roster.spec.ts`:
```ts
import { test, expect } from '@playwright/test'

const MAILPIT = 'http://127.0.0.1:54324'

async function latestOtp(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const list = await fetch(`${MAILPIT}/api/v1/messages?limit=50`).then((r) => r.json())
    const msg = (list.messages ?? []).find((m: any) =>
      (m.To ?? []).some((t: any) => t.Address?.toLowerCase() === email.toLowerCase()))
    if (msg) {
      const full = await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`).then((r) => r.json())
      const m = `${full.Text ?? ''} ${full.HTML ?? ''}`.match(/\b(\d{6})\b/)
      if (m) return m[1]
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('OTP not found')
}

async function signUpAndOnboard(page: any, email: string) {
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  const otp = await latestOtp(email)
  await page.getByPlaceholder('6-digit code').fill(otp)
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Roster E2E Institute')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })
}

test('admin creates a batch, adds students, imports a CSV (idempotent)', async ({ page }) => {
  await signUpAndOnboard(page, `roster_${Date.now()}@test.dev`)

  await page.goto('/dashboard/batches')
  await page.getByPlaceholder('Batch name').fill('Physics A')
  await page.getByRole('button', { name: 'Add batch' }).click()
  await expect(page.getByRole('link', { name: /Physics A/ })).toBeVisible({ timeout: 10000 })

  await page.getByRole('link', { name: /Physics A/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/batches\//)

  // Add one student via the form (uses import_students single-row)
  await page.getByPlaceholder('Student name').fill('Manual Student')
  await page.getByPlaceholder('Roll no').fill('100')
  await page.getByRole('button', { name: 'Add student' }).click()
  await expect(page.getByRole('cell', { name: 'Manual Student' })).toBeVisible({ timeout: 10000 })

  // Import a CSV via the hidden file input
  const csv = 'name,roll_no,father_phone\nAsha,1,111\nBen,2,222\n'
  await page.setInputFiles('input[type=file]', {
    name: 'class.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
  })
  await expect(page.getByText(/Imported: 2 created/)).toBeVisible({ timeout: 10000 })
  await expect(page.getByRole('cell', { name: 'Asha' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Ben' })).toBeVisible()

  // Re-import the SAME CSV — must update, not duplicate (still exactly one Asha row)
  await page.setInputFiles('input[type=file]', {
    name: 'class.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
  })
  await expect(page.getByText(/2 updated/)).toBeVisible({ timeout: 10000 })
  await expect(page.getByRole('cell', { name: 'Asha' })).toHaveCount(1)
})
```

- [ ] **Step 2: Run the e2e test**

Run: `npm run test:e2e`
Expected: PASS — both e2e specs (onboarding + roster) green. Iterate on selectors if the rendered text differs; keep the assertions' intent (batch created, students appear, re-import updates without duplicating).

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/roster.spec.ts
git commit -m "test(e2e): roster create-batch + import + idempotent re-import"
```

---

## Definition of Done (Phase 1)

- [ ] `npm run test:db` green: roster schema, **cross-tenant + teacher-vs-teacher RLS isolation**, `create_batch`, and `import_students` tests all pass (on top of Phase 0's suites).
- [ ] `npm run test:unit` green (Phase 0's + `mapSheetRows`).
- [ ] `npm run test:e2e` passes: admin creates a batch, adds a student, imports a CSV, and a re-import updates without duplicating.
- [ ] A teacher can create a batch (auto-owned), manage only their batches/rosters; an admin manages all in the institute; no cross-tenant or cross-teacher access.
- [ ] Excel template downloads; roster import is idempotent (upsert by roll_no, enroll, skip+report invalid); roster export round-trips.
- [ ] `npm run build` succeeds.

## Notes / Reuse

- New tables followed the Phase 0 recipe (`institute_id` default `jwt_institute_id()`, `set_updated_at` trigger, RLS keyed on `jwt_institute_id()`/`jwt_role()`, isolation test before app code) — the same recipe Phase 2 (attendance) will follow for `attendance_sessions`/`attendance_records`, scoping teacher access via `teacher_owns_batch`.
- `teacher_owns_batch(uuid)` / `teacher_can_access_student(uuid)` are reusable ownership predicates for later phases (attendance, fees) — they're `SECURITY DEFINER` to avoid policy recursion.
- The same migration numbering continues at `0010+` for Phase 2.
- Carryover follow-ups from Phase 0 still open: wire `test:e2e` into CI, `next lint` script, SW cache strategy, `middleware.ts → proxy.ts`.
- **`xlsx` (SheetJS) npm advisories:** the npm `xlsx` package has known CVEs (prototype pollution / ReDoS). The maintained, patched build is distributed from SheetJS's own CDN (`https://cdn.sheetjs.com/...`), not npm. Follow-up: either switch to the CDN tarball/pin a safe version, or sandbox parsing. Low risk here (parsing trusted teacher uploads, client-side), but track before production.
