begin;
select plan(15);

select has_table('public', 'batches', 'batches table exists');
select has_table('public', 'batch_teachers', 'batch_teachers table exists');
select has_table('public', 'students', 'students table exists');
select has_table('public', 'enrollments', 'enrollments table exists');

select col_is_fk('public', 'batches', 'institute_id', 'batches.institute_id FK');
select col_is_fk('public', 'batch_teachers', 'batch_id', 'batch_teachers.batch_id FK');
select col_is_fk('public', 'enrollments', 'student_id', 'enrollments.student_id FK');

select is(
  (select count(*)::int from pg_indexes
     where schemaname='public' and tablename='batch_teachers' and indexdef ilike '%unique%batch_id%teacher_id%'),
  1, 'batch_teachers unique(batch_id,teacher_id)');
select is(
  (select count(*)::int from pg_indexes
     where schemaname='public' and tablename='enrollments' and indexdef ilike '%unique%student_id%batch_id%'),
  1, 'enrollments unique(student_id,batch_id)');

select is(
  (select count(*)::int from pg_indexes
     where schemaname='public' and tablename='students'
       and indexdef ilike '%unique%(institute_id, roll_no)%' and indexdef ilike '%where (roll_no is not null)%'),
  1, 'students partial unique(institute_id, roll_no) where roll_no not null');

select is((select confdeltype::text from pg_constraint where conname='enrollments_student_id_fkey'), 'c',
  'enrollments.student_id ON DELETE CASCADE');
select is((select confdeltype::text from pg_constraint where conname='enrollments_batch_id_fkey'), 'c',
  'enrollments.batch_id ON DELETE CASCADE');

select has_trigger('public', 'batches', 'batches_set_updated_at', 'batches updated_at trigger');
select has_trigger('public', 'students', 'students_set_updated_at', 'students updated_at trigger');

select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='batches' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'batches.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
