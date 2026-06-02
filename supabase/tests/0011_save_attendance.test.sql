begin;
select plan(8);

insert into public.institutes (id, name) values ('d0000000-0000-0000-0000-0000000000d1', 'Inst D');
insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  ('d0000000-0000-0000-0000-0000000000e2', 'T2@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('d0000000-0000-0000-0000-0000000000e1', 'd0000000-0000-0000-0000-0000000000d1', 'teacher'),
  ('d0000000-0000-0000-0000-0000000000e2', 'd0000000-0000-0000-0000-0000000000d1', 'teacher');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000d8', 'd0000000-0000-0000-0000-0000000000d1', 'D Batch');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d8', 'd0000000-0000-0000-0000-0000000000e1');
insert into public.students (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000a8', 'd0000000-0000-0000-0000-0000000000d1', 'S1'),
  ('00000000-0000-0000-0000-0000000000a9', 'd0000000-0000-0000-0000-0000000000d1', 'S2'),
  ('00000000-0000-0000-0000-0000000000aa', 'd0000000-0000-0000-0000-0000000000d1', 'S3');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000d8'),
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-0000000000d8');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('d0000000-0000-0000-0000-0000000000e1','d0000000-0000-0000-0000-0000000000d1','teacher');

-- First save: S1 present, S2 absent, S3 (not enrolled) skipped
select is(
  public.save_attendance('00000000-0000-0000-0000-0000000000d8', date '2026-06-01', $j$[
    {"student_id":"00000000-0000-0000-0000-0000000000a8","status":"present"},
    {"student_id":"00000000-0000-0000-0000-0000000000a9","status":"absent"},
    {"student_id":"00000000-0000-0000-0000-0000000000aa","status":"present"}
  ]$j$::jsonb) ->> 'saved', '2', 'saves 2 enrolled, skips non-enrolled');
select is((select count(*)::int from public.attendance_records r
  join public.attendance_sessions s on s.id=r.session_id where s.batch_id='00000000-0000-0000-0000-0000000000d8'),
  2, '2 records persisted');
select is((select count(*)::int from public.attendance_sessions where batch_id='00000000-0000-0000-0000-0000000000d8'),
  1, 'one session for the date');

-- Re-save same date: edit S1 -> late, unmark S2 (null) -> cleared
select is(
  public.save_attendance('00000000-0000-0000-0000-0000000000d8', date '2026-06-01', $j$[
    {"student_id":"00000000-0000-0000-0000-0000000000a8","status":"late"},
    {"student_id":"00000000-0000-0000-0000-0000000000a9","status":null}
  ]$j$::jsonb) ->> 'cleared', '1', 're-save clears the unmarked student');
select is((select status::text from public.attendance_records r
  join public.attendance_sessions s on s.id=r.session_id
  where s.batch_id='00000000-0000-0000-0000-0000000000d8' and r.student_id='00000000-0000-0000-0000-0000000000a8'),
  'late', 'S1 updated to late');
select is((select count(*)::int from public.attendance_records r
  join public.attendance_sessions s on s.id=r.session_id
  where s.batch_id='00000000-0000-0000-0000-0000000000d8'),
  1, 'S2 record removed (now 1 record)');
select is((select count(*)::int from public.attendance_sessions where batch_id='00000000-0000-0000-0000-0000000000d8'),
  1, 'still one session after re-save (upsert)');

-- Non-owner teacher rejected
select pg_temp.act('d0000000-0000-0000-0000-0000000000e2','d0000000-0000-0000-0000-0000000000d1','teacher');
select throws_ok(
  $r$ select public.save_attendance('00000000-0000-0000-0000-0000000000d8', date '2026-06-01',
    $j$[{"student_id":"00000000-0000-0000-0000-0000000000a8","status":"present"}]$j$::jsonb) $r$,
  '42501', null, 'non-owner teacher cannot save attendance');

select * from finish();
rollback;
