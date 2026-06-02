begin;
select plan(7);

insert into public.institutes (id, name) values ('d0000000-0000-0000-0000-000000000001', 'Inst D');
insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-0000000000a1', 'td@t.dev'),
  ('d0000000-0000-0000-0000-0000000000a2', 'td2@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('d0000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001', 'teacher'),
  ('d0000000-0000-0000-0000-0000000000a2', 'd0000000-0000-0000-0000-000000000001', 'teacher');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000d1', 'd0000000-0000-0000-0000-000000000001', 'D Batch');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d1', 'd0000000-0000-0000-0000-0000000000a1');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('d0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-000000000001','teacher');

select is(
  public.import_students('00000000-0000-0000-0000-0000000000d1', $j$[
    {"name":"Asha","roll_no":"1","father_phone":"111"},
    {"name":"Ben","roll_no":"2"},
    {"name":"  ","roll_no":"3"}
  ]$j$::jsonb) ->> 'created', '2', 'first import creates 2 students');

select is((select count(*)::int from public.enrollments
  where batch_id='00000000-0000-0000-0000-0000000000d1'), 2, '2 students enrolled');

select is(
  jsonb_array_length(
    public.import_students('00000000-0000-0000-0000-0000000000d1', $j$[{"name":"","roll_no":"9"}]$j$::jsonb) -> 'skipped'),
  1, 'invalid row is skipped & reported');

select is(
  public.import_students('00000000-0000-0000-0000-0000000000d1', $j$[
    {"name":"Asha Updated","roll_no":"1","father_phone":"999"}
  ]$j$::jsonb) ->> 'updated', '1', 're-import updates by roll_no');
select is((select name from public.students where institute_id='d0000000-0000-0000-0000-000000000001' and roll_no='1'),
  'Asha Updated', 'student row updated in place');
select is((select count(*)::int from public.students where institute_id='d0000000-0000-0000-0000-000000000001' and roll_no='1'),
  1, 'no duplicate created on re-import');

select pg_temp.act('d0000000-0000-0000-0000-0000000000a2','d0000000-0000-0000-0000-000000000001','teacher');
select throws_ok(
  $r$ select public.import_students('00000000-0000-0000-0000-0000000000d1', $j$[{"name":"X"}]$j$::jsonb) $r$,
  '42501', null, 'non-owner teacher cannot import into the batch');

select * from finish();
rollback;
