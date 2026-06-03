begin;
select plan(13);

insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'Inst A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Inst B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000aa01', 'adminA@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  ('a0000000-0000-0000-0000-0000000000c1', 'stud1@t.dev'),
  ('a0000000-0000-0000-0000-0000000000d1', 'parent1@t.dev'),
  ('b0000000-0000-0000-0000-00000000bb01', 'adminB@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-00000000aa01', 'a0000000-0000-0000-0000-0000000000a1', 'admin'),
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-0000000000a1', 'student'),
  ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000a1', 'parent'),
  ('b0000000-0000-0000-0000-00000000bb01', 'b0000000-0000-0000-0000-0000000000b1', 'admin');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000a1', 'Batch X');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000e1');
insert into public.students (id, institute_id, name, profile_id) values
  ('00000000-0000-0000-0000-0000000000c8', 'a0000000-0000-0000-0000-0000000000a1', 'S One', 'a0000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c9', 'a0000000-0000-0000-0000-0000000000a1', 'S Two', null);
insert into public.parent_links (institute_id, parent_profile_id, student_id) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c8');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000b8'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000b8');
insert into public.attendance_sessions (id, institute_id, batch_id, date) values
  ('00000000-0000-0000-0000-0000000000f8', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', date '2026-06-01');
insert into public.attendance_records (institute_id, session_id, student_id, status) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-0000000000c8', 'present'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-0000000000c9', 'absent');
insert into public.fee_invoices (id, institute_id, student_id, amount, period_label) values
  ('00000000-0000-0000-0000-00000000a001', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c8', 1000, '2026-06'),
  ('00000000-0000-0000-0000-00000000a002', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c9', 1000, '2026-06');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('a0000000-0000-0000-0000-0000000000c1','a0000000-0000-0000-0000-0000000000a1','student');
select is((select count(*)::int from public.students), 1, 'student sees only own student row');
select is((select name from public.students), 'S One', 'student sees S One');
select is((select count(*)::int from public.attendance_records), 1, 'student sees only own attendance');
select is((select count(*)::int from public.fee_invoices), 1, 'student sees only own invoices');
select is((select count(*)::int from public.attendance_sessions), 1, 'student sees the session of their record');
select throws_ok(
  $i$ insert into public.attendance_records (session_id, student_id, status)
      values ('00000000-0000-0000-0000-0000000000f8','00000000-0000-0000-0000-0000000000c8','late') $i$,
  '42501', null, 'student cannot write attendance');

select pg_temp.act('a0000000-0000-0000-0000-0000000000d1','a0000000-0000-0000-0000-0000000000a1','parent');
select is((select count(*)::int from public.students), 1, 'parent sees only their child');
select is((select count(*)::int from public.fee_invoices), 1, 'parent sees only child invoices');
select is((select count(*)::int from public.attendance_records), 1, 'parent sees only child attendance');
select throws_ok(
  $i$ insert into public.notices (title, created_by) values ('x','a0000000-0000-0000-0000-0000000000d1') $i$,
  '42501', null, 'parent cannot post notices');

select pg_temp.act('a0000000-0000-0000-0000-00000000aa01','a0000000-0000-0000-0000-0000000000a1','admin');
select is((select count(*)::int from public.students), 2, 'admin sees all students');

select pg_temp.act('b0000000-0000-0000-0000-00000000bb01','b0000000-0000-0000-0000-0000000000b1','admin');
select is((select count(*)::int from public.students), 0, 'admin B sees no A students');
select is((select count(*)::int from public.attendance_records), 0, 'admin B sees no A attendance');

select * from finish();
rollback;
