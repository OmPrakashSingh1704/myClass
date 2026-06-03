begin;
select plan(9);

insert into public.institutes (id, name) values ('e0000000-0000-0000-0000-0000000000e1', 'Inst E');
insert into auth.users (id, email) values
  ('e0000000-0000-0000-0000-0000000000f1', 'T1@t.dev'),
  ('e0000000-0000-0000-0000-0000000000f2', 'T2@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('e0000000-0000-0000-0000-0000000000f1', 'e0000000-0000-0000-0000-0000000000e1', 'teacher'),
  ('e0000000-0000-0000-0000-0000000000f2', 'e0000000-0000-0000-0000-0000000000e1', 'teacher');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000d8', 'e0000000-0000-0000-0000-0000000000e1', 'X'),
  ('00000000-0000-0000-0000-0000000000d9', 'e0000000-0000-0000-0000-0000000000e1', 'Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d8', 'e0000000-0000-0000-0000-0000000000f1'),
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d9', 'e0000000-0000-0000-0000-0000000000f2');
insert into public.students (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000a8', 'e0000000-0000-0000-0000-0000000000e1', 'S1'),
  ('00000000-0000-0000-0000-0000000000a9', 'e0000000-0000-0000-0000-0000000000e1', 'S2 (not enrolled)');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000d8');
insert into public.exams (id, institute_id, batch_id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d8', 'Exam');
insert into public.exam_subjects (id, institute_id, exam_id, name, max_marks, pass_marks) values
  ('00000000-0000-0000-0000-0000000000e5', 'e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'Math', 100, 33);

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('e0000000-0000-0000-0000-0000000000f1','e0000000-0000-0000-0000-0000000000e1','teacher');

select is(
  public.save_marks('00000000-0000-0000-0000-0000000000c1', $j$[
    {"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-0000000000e5","obtained_marks":77},
    {"student_id":"00000000-0000-0000-0000-0000000000a9","exam_subject_id":"00000000-0000-0000-0000-0000000000e5","obtained_marks":50}
  ]$j$::jsonb) ->> 'saved', '1', 'saves enrolled student, skips non-enrolled');
select is((select obtained_marks::int from public.marks where student_id='00000000-0000-0000-0000-0000000000a8'), 77, 'mark stored');
select is(
  jsonb_array_length(
    public.save_marks('00000000-0000-0000-0000-0000000000c1', $j$[
      {"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-0000000000e5","obtained_marks":150}
    ]$j$::jsonb) -> 'skipped'),
  1, 'over-max is skipped');
select is((select obtained_marks::int from public.marks where student_id='00000000-0000-0000-0000-0000000000a8'), 77, 'over-max did not overwrite');
select is(
  public.save_marks('00000000-0000-0000-0000-0000000000c1', $j$[
    {"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-0000000000e5","obtained_marks":null}
  ]$j$::jsonb) ->> 'cleared', '1', 'null clears the mark');
select is((select count(*)::int from public.marks where exam_id='00000000-0000-0000-0000-0000000000c1'), 0, 'mark removed');

-- malformed value is skipped per-row (does not abort the whole call); good row in same batch still saved
select is(
  public.save_marks('00000000-0000-0000-0000-0000000000c1', $j$[
    {"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-0000000000e5","obtained_marks":"abc"},
    {"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-0000000000e5","obtained_marks":88}
  ]$j$::jsonb) ->> 'saved', '1', 'malformed row skipped, good row in same batch saved');
select is((select obtained_marks::int from public.marks where student_id='00000000-0000-0000-0000-0000000000a8'), 88, 'good row persisted despite malformed sibling');

select pg_temp.act('e0000000-0000-0000-0000-0000000000f2','e0000000-0000-0000-0000-0000000000e1','teacher');
select throws_ok(
  $r$ select public.save_marks('00000000-0000-0000-0000-0000000000c1', $j$[{"student_id":"00000000-0000-0000-0000-0000000000a8","exam_subject_id":"00000000-0000-0000-0000-0000000000e5","obtained_marks":10}]$j$::jsonb) $r$,
  '42501', null, 'non-owner teacher cannot save marks');

select * from finish();
rollback;
