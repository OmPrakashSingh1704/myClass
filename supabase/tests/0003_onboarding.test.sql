begin;
select plan(3);

insert into auth.users (id, email) values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'new-admin@test.dev');

-- Act as a fresh user with NO institute_id claim
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims',
  json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc')::text, true);

-- Create institute via RPC
select lives_ok(
  $r$ select public.create_institute('Gamma Coaching', 'Owner Name') $r$,
  'fresh user can create an institute');

select is(
  (select count(*) from public.profiles
     where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc')::int, 1,
  'admin profile was created for the caller');

select is(
  (select role::text from public.profiles
     where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'), 'admin',
  'caller is the institute admin');

select * from finish();
rollback;
