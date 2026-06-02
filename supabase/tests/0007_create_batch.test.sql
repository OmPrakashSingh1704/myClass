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
select is((select count(*)::int from public.batches where name='Algebra'), 1, 'teacher sees their new batch');
select is(
  (select count(*)::int from public.batch_teachers bt join public.batches b on b.id=bt.batch_id
     where b.name='Algebra' and bt.teacher_id='c0000000-0000-0000-0000-0000000000c1'),
  1, 'teacher auto-assigned to their batch');

-- Admin creates a batch but is NOT auto-assigned
select pg_temp.act('c0000000-0000-0000-0000-0000000000aa','c0000000-0000-0000-0000-000000000001','admin');
select public.create_batch('Geometry','Math',null);
select is(
  (select count(*)::int from public.batch_teachers bt join public.batches b on b.id=bt.batch_id
     where b.name='Geometry'),
  0, 'admin-created batch has no auto-assignment');

select * from finish();
rollback;
