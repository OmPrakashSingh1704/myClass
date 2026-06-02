begin;
select plan(13);

select has_table('public', 'attendance_sessions', 'attendance_sessions exists');
select has_table('public', 'attendance_records', 'attendance_records exists');
select has_type('public', 'attendance_status', 'attendance_status enum exists');

select col_is_fk('public', 'attendance_sessions', 'batch_id', 'sessions.batch_id FK');
select col_is_fk('public', 'attendance_records', 'session_id', 'records.session_id FK');
select col_is_fk('public', 'attendance_records', 'student_id', 'records.student_id FK');

select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='attendance_sessions'
     and indexdef ilike '%unique%batch_id%date%'),
  1, 'unique(batch_id, date) on sessions');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='attendance_records'
     and indexdef ilike '%unique%session_id%student_id%'),
  1, 'unique(session_id, student_id) on records');

select is((select confdeltype::text from pg_constraint where conname='attendance_records_session_id_fkey'), 'c',
  'records.session_id ON DELETE CASCADE');
select is((select confdeltype::text from pg_constraint where conname='attendance_sessions_batch_id_fkey'), 'c',
  'sessions.batch_id ON DELETE CASCADE');

select has_trigger('public', 'attendance_sessions', 'attendance_sessions_set_updated_at', 'sessions updated_at trigger');
select has_trigger('public', 'attendance_records', 'attendance_records_set_updated_at', 'records updated_at trigger');

select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='attendance_sessions' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'sessions.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
