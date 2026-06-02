begin;
select plan(3);

insert into public.institutes (id, name) values
  ('33333333-3333-3333-3333-333333333333', 'Delta Coaching');
insert into auth.users (id, email) values
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'd@test.dev');
insert into public.profiles (id, institute_id, role) values
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', '33333333-3333-3333-3333-333333333333', 'teacher');

-- The hook receives an event jsonb and returns claims merged in.
select is(
  public.custom_access_token_hook(
    jsonb_build_object('user_id', 'dddddddd-dddd-dddd-dddd-dddddddddddd',
                       'claims', '{}'::jsonb)
  ) -> 'claims' ->> 'institute_id',
  '33333333-3333-3333-3333-333333333333',
  'hook injects institute_id');

select is(
  public.custom_access_token_hook(
    jsonb_build_object('user_id', 'dddddddd-dddd-dddd-dddd-dddddddddddd',
                       'claims', '{}'::jsonb)
  ) -> 'claims' ->> 'user_role',
  'teacher',
  'hook injects user_role');

-- Critical: GoTrue runs the hook AS supabase_auth_admin under RLS.  Without an
-- explicit GRANT + permissive policy the hook reads zero rows and injects no claims.
-- Verify the grant is in place so the role can SELECT profiles.
select is(
  has_table_privilege('supabase_auth_admin', 'public.profiles', 'SELECT'),
  true,
  'supabase_auth_admin can SELECT profiles (required for token hook under RLS)');

select * from finish();
rollback;
