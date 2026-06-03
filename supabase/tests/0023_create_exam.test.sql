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
  ('00000000-0000-0000-0000-0000000000f1', 'd0000000-0000-0000-0000-0000000000d1', 'Term');
insert into public.template_subjects (institute_id, template_id, name, max_marks, pass_marks, position) values
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f1', 'Math', 100, 33, 0),
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f1', 'Science', 50, 17, 1);

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('d0000000-0000-0000-0000-0000000000e1','d0000000-0000-0000-0000-0000000000d1','teacher');
select lives_ok(
  $r$ select public.create_exam('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d8','Mid Term', date '2026-06-15') $r$,
  'owning teacher creates an exam');
select is((select count(*)::int from public.exam_subjects es join public.exams e on e.id=es.exam_id where e.batch_id='00000000-0000-0000-0000-0000000000d8'),
  2, 'two subjects snapshotted');
select is((select max_marks::int from public.exam_subjects where name='Math' limit 1), 100, 'Math max copied');
select pg_temp.act('d0000000-0000-0000-0000-0000000000e2','d0000000-0000-0000-0000-0000000000d1','teacher');
select throws_ok(
  $r$ select public.create_exam('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d8','X', null) $r$,
  '42501', null, 'non-owner teacher cannot create an exam for the batch');

select * from finish();
rollback;
