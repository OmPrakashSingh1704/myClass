begin;
select plan(8);

select has_column('public', 'students', 'profile_id', 'students.profile_id added');
select col_is_fk('public', 'students', 'profile_id', 'students.profile_id is a FK');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='students'
     and indexdef ilike '%unique%(profile_id)%' and indexdef ilike '%where (profile_id is not null)%'),
  1, 'students partial unique(profile_id) where not null');

select has_table('public', 'parent_links', 'parent_links exists');
select col_is_fk('public', 'parent_links', 'parent_profile_id', 'parent_links.parent_profile_id FK');
select col_is_fk('public', 'parent_links', 'student_id', 'parent_links.student_id FK');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='parent_links'
     and indexdef ilike '%unique%parent_profile_id%student_id%'),
  1, 'unique(parent_profile_id, student_id)');
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='parent_links' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'parent_links.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
