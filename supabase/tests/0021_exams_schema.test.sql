begin;
select plan(12);

select has_table('public', 'marksheet_templates', 'marksheet_templates exists');
select has_table('public', 'template_subjects', 'template_subjects exists');
select has_table('public', 'exams', 'exams exists');
select has_table('public', 'exam_subjects', 'exam_subjects exists');
select has_table('public', 'marks', 'marks exists');

select col_is_fk('public', 'exam_subjects', 'exam_id', 'exam_subjects.exam_id FK');
select col_is_fk('public', 'marks', 'exam_subject_id', 'marks.exam_subject_id FK');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='marks'
     and indexdef ilike '%unique%exam_subject_id%student_id%'),
  1, 'unique(exam_subject_id, student_id) on marks');
select isnt(
  (select pg_get_constraintdef(oid) from pg_constraint
     where conrelid='public.template_subjects'::regclass and contype='c'
       and pg_get_constraintdef(oid) ilike '%pass_marks%max_marks%'),
  null, 'template_subjects has pass_marks <= max_marks check');
select isnt(
  (select pg_get_constraintdef(oid) from pg_constraint
     where conrelid='public.marks'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%obtained_marks >%'),
  null, 'marks has obtained_marks >= 0 check');
select has_trigger('public', 'exams', 'exams_set_updated_at', 'exams updated_at trigger');
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='exams' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'exams.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
