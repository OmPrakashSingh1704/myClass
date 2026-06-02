begin;
select plan(14);

insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-000000000001', 'Inst A'),
  ('b0000000-0000-0000-0000-000000000002', 'Inst B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000aa', 'admin-a@t.dev'),
  ('a0000000-0000-0000-0000-00000000e001', 'teacher1-a@t.dev'),
  ('a0000000-0000-0000-0000-00000000e002', 'teacher2-a@t.dev'),
  ('b0000000-0000-0000-0000-0000000000bb', 'admin-b@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-0000000000aa', 'a0000000-0000-0000-0000-000000000001', 'admin'),
  ('a0000000-0000-0000-0000-00000000e001', 'a0000000-0000-0000-0000-000000000001', 'teacher'),
  ('a0000000-0000-0000-0000-00000000e002', 'a0000000-0000-0000-0000-000000000001', 'teacher'),
  ('b0000000-0000-0000-0000-0000000000bb', 'b0000000-0000-0000-0000-000000000002', 'admin');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-000000000b01', 'a0000000-0000-0000-0000-000000000001', 'Batch X'),
  ('00000000-0000-0000-0000-000000000b02', 'a0000000-0000-0000-0000-000000000001', 'Batch Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000b01', 'a0000000-0000-0000-0000-00000000e001'),
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000b02', 'a0000000-0000-0000-0000-00000000e002');
insert into public.students (id, institute_id, name, roll_no) values
  ('00000000-0000-0000-0000-000000000cc1', 'a0000000-0000-0000-0000-000000000001', 'S One', 'R1'),
  ('00000000-0000-0000-0000-000000000cc2', 'a0000000-0000-0000-0000-000000000001', 'S Two', 'R2');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000cc1', '00000000-0000-0000-0000-000000000b01'),
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000cc2', '00000000-0000-0000-0000-000000000b02');

-- Helper: set JWT claims to simulate an authenticated session
create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'institute_id', inst, 'user_role', role)::text, true);
end $$;

-- Helpers that run DML at top level (required for data-modifying CTEs)
create or replace function pg_temp.try_update_batch_y() returns int
language plpgsql security invoker as $$
declare n int;
begin
  with u as (update public.batches set subject='hack'
             where id='00000000-0000-0000-0000-000000000b02' returning 1)
  select count(*)::int into n from u;
  return n;
end $$;

create or replace function pg_temp.try_delete_student2() returns int
language plpgsql security invoker as $$
declare n int;
begin
  with d as (delete from public.students
             where id='00000000-0000-0000-0000-000000000cc2' returning 1)
  select count(*)::int into n from d;
  return n;
end $$;

-- Act as Teacher 1 (owns Batch X, not Batch Y)
select pg_temp.act('a0000000-0000-0000-0000-00000000e001','a0000000-0000-0000-0000-000000000001','teacher');
select is((select count(*)::int from public.batches), 1, 'T1 sees only their batch');
select is((select name from public.batches), 'Batch X', 'T1 sees Batch X');
select is((select count(*)::int from public.students), 1, 'T1 sees only their student');
select is((select name from public.students), 'S One', 'T1 sees S One');
select is(pg_temp.try_update_batch_y(), 0, 'T1 cannot update Batch Y');
select is(pg_temp.try_delete_student2(), 0, 'T1 cannot delete S2');
select throws_ok(
  $i$ insert into public.enrollments (student_id, batch_id)
      values ('00000000-0000-0000-0000-000000000cc1','00000000-0000-0000-0000-000000000b02') $i$,
  '42501', null, 'T1 cannot enroll into Batch Y');
select throws_ok(
  $i$ insert into public.batch_teachers (batch_id, teacher_id)
      values ('00000000-0000-0000-0000-000000000b01','a0000000-0000-0000-0000-00000000e002') $i$,
  '42501', null, 'T1 cannot assign T2');
select throws_ok(
  $i$ insert into public.batch_teachers (batch_id, teacher_id)
      values ('00000000-0000-0000-0000-000000000b02','a0000000-0000-0000-0000-00000000e001') $i$,
  '42501', null, 'T1 cannot self-assign onto Batch Y');
-- Reset to superuser to bypass RLS for the seed insert, then T1 enrolls S3 into their batch
set local role postgres;
insert into public.students (id, institute_id, name, roll_no) values
  ('00000000-0000-0000-0000-000000000cc3', 'a0000000-0000-0000-0000-000000000001', 'S Three', 'R3');
select pg_temp.act('a0000000-0000-0000-0000-00000000e001','a0000000-0000-0000-0000-000000000001','teacher');
select lives_ok(
  $i$ insert into public.enrollments (student_id, batch_id)
      values ('00000000-0000-0000-0000-000000000cc3','00000000-0000-0000-0000-000000000b01') $i$,
  'T1 can enroll into their own batch');

-- Act as Admin A (same institute)
select pg_temp.act('a0000000-0000-0000-0000-0000000000aa','a0000000-0000-0000-0000-000000000001','admin');
select is((select count(*)::int from public.batches), 2, 'Admin A sees all batches');
select cmp_ok((select count(*)::int from public.students), '>=', 2, 'Admin A sees all students');

-- Act as Admin B (different institute — cross-tenant isolation)
select pg_temp.act('b0000000-0000-0000-0000-0000000000bb','b0000000-0000-0000-0000-000000000002','admin');
select is((select count(*)::int from public.batches), 0, 'Admin B sees no A batches (cross-tenant)');
select is((select count(*)::int from public.students), 0, 'Admin B sees no A students (cross-tenant)');

select * from finish();
rollback;
