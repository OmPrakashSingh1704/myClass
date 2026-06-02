begin;
select plan(13);

select has_table('public', 'institutes', 'institutes table exists');
select has_table('public', 'profiles', 'profiles table exists');

select has_column('public', 'profiles', 'institute_id', 'profiles.institute_id exists');
select has_column('public', 'profiles', 'role', 'profiles.role exists');

select col_is_fk('public', 'profiles', 'institute_id', 'profiles.institute_id is a FK');
select col_is_fk('public', 'profiles', 'id', 'profiles.id references auth.users');

-- profiles.institute_id FK must cascade so tenant deletion cleans up profiles
select is(
  (select confdeltype::text from pg_constraint where conname = 'profiles_institute_id_fkey'),
  'c', 'profiles.institute_id is ON DELETE CASCADE');

-- claim helpers exist with the right return types
select has_function('public', 'jwt_institute_id', 'helper jwt_institute_id() exists');
select function_returns('public', 'jwt_institute_id', 'uuid', 'jwt_institute_id() returns uuid');
select has_function('public', 'jwt_role', 'helper jwt_role() exists');
select function_returns('public', 'jwt_role', 'text', 'jwt_role() returns text');

-- updated_at maintenance triggers are wired
select has_trigger('public', 'institutes', 'institutes_set_updated_at',
  'institutes has updated_at trigger');
select has_trigger('public', 'profiles', 'profiles_set_updated_at',
  'profiles has updated_at trigger');

select * from finish();
rollback;
