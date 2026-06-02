begin;
select plan(8);

select has_table('public', 'institutes', 'institutes table exists');
select has_table('public', 'profiles', 'profiles table exists');

select has_column('public', 'profiles', 'institute_id', 'profiles.institute_id exists');
select has_column('public', 'profiles', 'role', 'profiles.role exists');

select col_is_fk('public', 'profiles', 'institute_id', 'profiles.institute_id is a FK');
select col_is_fk('public', 'profiles', 'id', 'profiles.id references auth.users');

select has_function('public', 'jwt_institute_id', 'helper jwt_institute_id() exists');
select has_function('public', 'current_role_name', 'helper current_role_name() exists');

select * from finish();
rollback;
