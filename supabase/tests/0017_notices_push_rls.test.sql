begin;
select plan(10);

insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'Inst A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Inst B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000aa01', 'adminA@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  ('b0000000-0000-0000-0000-00000000bb01', 'adminB@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-00000000aa01', 'a0000000-0000-0000-0000-0000000000a1', 'admin'),
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('b0000000-0000-0000-0000-00000000bb01', 'b0000000-0000-0000-0000-0000000000b1', 'admin');
insert into public.notices (id, institute_id, title, created_by) values
  ('00000000-0000-0000-0000-00000000ee01', 'a0000000-0000-0000-0000-0000000000a1', 'Hello A', 'a0000000-0000-0000-0000-00000000aa01');
insert into public.push_subscriptions (id, institute_id, profile_id, endpoint, keys) values
  ('00000000-0000-0000-0000-00000000ff01', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000e1', 'https://push/ep-t1', '{"p256dh":"x","auth":"y"}');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;
-- helper for the data-modifying-CTE update-denied checks (CTE-in-subquery is rejected by Postgres)
create or replace function pg_temp.try_edit_notice(nid text) returns int
language plpgsql security invoker as $$
declare n int;
begin
  with u as (update public.notices set title='edited-'||nid where id=nid::uuid returning 1)
  select count(*) into n from u;
  return n;
end $$;

-- Teacher T1 (member) reads the institute notice
select pg_temp.act('a0000000-0000-0000-0000-0000000000e1','a0000000-0000-0000-0000-0000000000a1','teacher');
select is((select count(*)::int from public.notices), 1, 'member reads institute notice');
-- T1 can post a notice (created_by = self)
select lives_ok(
  $i$ insert into public.notices (title, created_by)
      values ('From T1', 'a0000000-0000-0000-0000-0000000000e1') $i$,
  'teacher can post a notice');
-- T1 cannot post as another user
select throws_ok(
  $i$ insert into public.notices (title, created_by)
      values ('Spoof', 'a0000000-0000-0000-0000-00000000aa01') $i$,
  '42501', null, 'cannot post a notice as another user');
-- T1 cannot edit the admin's notice (not creator, not admin) -> 0 rows
select is(pg_temp.try_edit_notice('00000000-0000-0000-0000-00000000ee01'), 0, 'teacher cannot edit admin notice');
-- T1 sees own push subscription; can add own
select is((select count(*)::int from public.push_subscriptions), 1, 'T1 sees own subscription');
select lives_ok(
  $i$ insert into public.push_subscriptions (profile_id, endpoint, keys)
      values ('a0000000-0000-0000-0000-0000000000e1', 'https://push/ep-t1b', '{"p256dh":"a","auth":"b"}') $i$,
  'T1 can add own subscription');
-- T1 cannot add a subscription for another user
select throws_ok(
  $i$ insert into public.push_subscriptions (profile_id, endpoint, keys)
      values ('a0000000-0000-0000-0000-00000000aa01', 'https://push/ep-spoof', '{}') $i$,
  '42501', null, 'cannot add a subscription for another user');
-- Admin B (other tenant) sees no A data
select pg_temp.act('b0000000-0000-0000-0000-00000000bb01','b0000000-0000-0000-0000-0000000000b1','admin');
select is((select count(*)::int from public.notices), 0, 'Admin B sees no A notices');
select is((select count(*)::int from public.push_subscriptions), 0, 'Admin B sees no A subscriptions');
-- Admin A can edit any institute notice -> 1 row
select pg_temp.act('a0000000-0000-0000-0000-00000000aa01','a0000000-0000-0000-0000-0000000000a1','admin');
select is(pg_temp.try_edit_notice('00000000-0000-0000-0000-00000000ee01'), 1, 'admin can edit any institute notice');

select * from finish();
rollback;
