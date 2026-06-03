begin;
select plan(15);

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
  ('00000000-0000-0000-0000-00000000ff01', 'a0000000-0000-0000-0000-0000000000a1', 'Term');
insert into public.exams (id, institute_id, batch_id, name) values
  ('00000000-0000-0000-0000-00000000ee01', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', 'Exam X'),
  ('00000000-0000-0000-0000-00000000ee02', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9', 'Exam Y');
insert into public.exam_subjects (id, institute_id, exam_id, name, max_marks, pass_marks) values
  ('00000000-0000-0000-0000-0000000000e5', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000ee01', 'Math', 100, 33);
insert into public.marks (institute_id, exam_id, exam_subject_id, student_id, obtained_marks) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-0000000000c8', 77);

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('a0000000-0000-0000-0000-0000000000e1','a0000000-0000-0000-0000-0000000000a1','teacher');
select is((select count(*)::int from public.exams), 1, 'T1 sees only their batch exam');
select is((select name from public.exams), 'Exam X', 'T1 sees Exam X');
select is((select count(*)::int from public.marks), 1, 'T1 sees marks for their exam');
select is((select count(*)::int from public.marksheet_templates), 1, 'staff (teacher) can read templates');
select throws_ok(
  $i$ insert into public.marksheet_templates (name) values ('x') $i$,
  '42501', null, 'teacher cannot create a template');
select throws_ok(
  $i$ insert into public.marks (exam_id, exam_subject_id, student_id, obtained_marks)
      values ('00000000-0000-0000-0000-00000000ee02','00000000-0000-0000-0000-0000000000e5','00000000-0000-0000-0000-0000000000c8', 10) $i$,
  '42501', null, 'T1 cannot write marks into another batch exam');

select pg_temp.act('a0000000-0000-0000-0000-0000000000c1','a0000000-0000-0000-0000-0000000000a1','student');
select is((select count(*)::int from public.exams), 1, 'student sees their batch exam');
select is((select count(*)::int from public.marks), 1, 'student sees their own marks');
select is((select count(*)::int from public.marksheet_templates), 0, 'student sees no templates');
select throws_ok(
  $i$ insert into public.marks (exam_id, exam_subject_id, student_id, obtained_marks)
      values ('00000000-0000-0000-0000-00000000ee01','00000000-0000-0000-0000-0000000000e5','00000000-0000-0000-0000-0000000000c8', 99) $i$,
  '42501', null, 'student cannot write marks');

select pg_temp.act('a0000000-0000-0000-0000-00000000aa01','a0000000-0000-0000-0000-0000000000a1','admin');
select is((select count(*)::int from public.exams), 2, 'admin sees all exams');

select pg_temp.act('b0000000-0000-0000-0000-00000000bb01','b0000000-0000-0000-0000-0000000000b1','admin');
select is((select count(*)::int from public.exams), 0, 'admin B sees no A exams');
select is((select count(*)::int from public.marks), 0, 'admin B sees no A marks');

-- composite-FK tenant integrity: admin B cannot FK-attach child rows to institute A's exam
select throws_ok(
  $i$ insert into public.exam_subjects (institute_id, exam_id, name, max_marks, pass_marks)
      values ('b0000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000ee01','Inject',100,1) $i$,
  '23503', null, 'admin B cannot attach exam_subject to tenant A exam');
select throws_ok(
  $i$ insert into public.marks (institute_id, exam_id, exam_subject_id, student_id, obtained_marks)
      values ('b0000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000ee01','00000000-0000-0000-0000-0000000000e5','b0000000-0000-0000-0000-0000000000c9',5) $i$,
  '23503', null, 'admin B cannot attach mark to tenant A exam');

select * from finish();
rollback;
