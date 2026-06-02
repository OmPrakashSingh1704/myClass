begin;
select plan(5);

-- Seed two tenants and one profile each (as superuser, RLS not yet applied to setup)
insert into public.institutes (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Alpha Coaching'),
  ('22222222-2222-2222-2222-222222222222', 'Beta Coaching');

-- Fake auth users (auth.users is writable in test context)
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin-a@test.dev'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'admin-b@test.dev');

insert into public.profiles (id, institute_id, role, full_name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin', 'Admin A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'admin', 'Admin B');

-- Act as Admin A by setting the role + JWT claims that auth.jwt()/auth.uid() read.
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object(
  'sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'institute_id', '11111111-1111-1111-1111-111111111111',
  'user_role', 'admin')::text, true);

-- Admin A sees only Alpha
select is(
  (select count(*) from public.institutes)::int, 1,
  'Admin A sees exactly one institute');
select is(
  (select name from public.institutes), 'Alpha Coaching',
  'Admin A sees only Alpha');

-- Admin A cannot read Admin B's profile
select is(
  (select count(*) from public.profiles
    where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')::int, 0,
  'Admin A cannot see Beta profile');

-- Admin A cannot insert a profile into Beta (cross-tenant write blocked)
select throws_ok(
  $i$ insert into public.profiles (id, institute_id, role)
      values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', 'teacher') $i$,
  '42501',
  'new row violates row-level security policy for table "profiles"',
  'Admin A cannot write into Beta');

-- Switch to Admin B: sees only Beta
select set_config('request.jwt.claims', json_build_object(
  'sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'institute_id', '22222222-2222-2222-2222-222222222222',
  'user_role', 'admin')::text, true);
select is(
  (select name from public.institutes), 'Beta Coaching',
  'Admin B sees only Beta');

select * from finish();
rollback;
