begin;
select plan(11);

insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'Inst A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Inst B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000aa01', 'adminA@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e2', 'T2@t.dev'),
  ('b0000000-0000-0000-0000-00000000bb01', 'adminB@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-00000000aa01', 'a0000000-0000-0000-0000-0000000000a1', 'admin'),
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('b0000000-0000-0000-0000-00000000bb01', 'b0000000-0000-0000-0000-0000000000b1', 'admin');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000a1', 'Batch X'),
  ('00000000-0000-0000-0000-0000000000b9', 'a0000000-0000-0000-0000-0000000000a1', 'Batch Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000e1'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9', 'a0000000-0000-0000-0000-0000000000e2');
insert into public.students (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000c8', 'a0000000-0000-0000-0000-0000000000a1', 'Stud X'),
  ('00000000-0000-0000-0000-0000000000c9', 'a0000000-0000-0000-0000-0000000000a1', 'Stud Y');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000b8'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000b9');
insert into public.attendance_sessions (id, institute_id, batch_id, date) values
  ('00000000-0000-0000-0000-0000000000f8', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', date '2026-06-01'),
  ('00000000-0000-0000-0000-0000000000f9', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9', date '2026-06-01');
insert into public.attendance_records (institute_id, session_id, student_id, status) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-0000000000c8', 'present'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000c9', 'absent');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

-- Helpers for data-modifying statements (data-modifying CTEs must be at top level)
create or replace function pg_temp.try_update_batch_y_session() returns int
language plpgsql security invoker as $$
declare n int;
begin
  with u as (update public.attendance_sessions set date=date '2026-06-02'
             where id='00000000-0000-0000-0000-0000000000f9' returning 1)
  select count(*)::int into n from u;
  return n;
end $$;

create or replace function pg_temp.try_update_batch_y_record() returns int
language plpgsql security invoker as $$
declare n int;
begin
  with u as (update public.attendance_records set status='late'
             where session_id='00000000-0000-0000-0000-0000000000f9' returning 1)
  select count(*)::int into n from u;
  return n;
end $$;

select pg_temp.act('a0000000-0000-0000-0000-0000000000e1','a0000000-0000-0000-0000-0000000000a1','teacher');
select is((select count(*)::int from public.attendance_sessions), 1, 'T1 sees only their session');
select is((select count(*)::int from public.attendance_records), 1, 'T1 sees only their record');
select is((select status::text from public.attendance_records), 'present', 'T1 sees Batch X record');
select is(pg_temp.try_update_batch_y_session(), 0, 'T1 cannot update Batch Y session');
select is(pg_temp.try_update_batch_y_record(), 0, 'T1 cannot update Batch Y record');
select throws_ok(
  $i$ insert into public.attendance_records (session_id, student_id, status)
      values ('00000000-0000-0000-0000-0000000000f9','00000000-0000-0000-0000-0000000000c9','present') $i$,
  '42501', null, 'T1 cannot write into Batch Y session');

-- defense-in-depth: cannot record attendance for a student NOT enrolled in the session's batch
-- (session f8 = batch X which T1 owns; student c9 is enrolled only in batch Y)
select throws_ok(
  $i$ insert into public.attendance_records (session_id, student_id, status)
      values ('00000000-0000-0000-0000-0000000000f8','00000000-0000-0000-0000-0000000000c9','present') $i$,
  '42501', null, 'T1 cannot record a non-enrolled student in their own session');

select pg_temp.act('a0000000-0000-0000-0000-00000000aa01','a0000000-0000-0000-0000-0000000000a1','admin');
select is((select count(*)::int from public.attendance_sessions), 2, 'Admin A sees all sessions');
select is((select count(*)::int from public.attendance_records), 2, 'Admin A sees all records');

select pg_temp.act('b0000000-0000-0000-0000-00000000bb01','b0000000-0000-0000-0000-0000000000b1','admin');
select is((select count(*)::int from public.attendance_sessions), 0, 'Admin B sees no A sessions');
select is((select count(*)::int from public.attendance_records), 0, 'Admin B sees no A records');

select * from finish();
rollback;
