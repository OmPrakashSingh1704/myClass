begin;
select plan(15);

select has_table('public', 'fee_plans', 'fee_plans exists');
select has_table('public', 'fee_invoices', 'fee_invoices exists');
select has_table('public', 'fee_payments', 'fee_payments exists');
select has_table('public', 'fee_receipt_counters', 'fee_receipt_counters exists');
select has_type('public', 'fee_period', 'fee_period enum exists');
select has_type('public', 'payment_method', 'payment_method enum exists');

select col_is_fk('public', 'fee_invoices', 'student_id', 'invoices.student_id FK');
select col_is_fk('public', 'fee_payments', 'invoice_id', 'payments.invoice_id FK');

select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='fee_invoices'
     and indexdef ilike '%unique%plan_id%student_id%period_label%' and indexdef ilike '%where (plan_id is not null)%'),
  1, 'partial unique(plan_id, student_id, period_label) where plan_id not null');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='fee_payments'
     and indexdef ilike '%unique%institute_id%receipt_no%'),
  1, 'unique(institute_id, receipt_no) on payments');

select is((select confdeltype::text from pg_constraint where conname='fee_payments_invoice_id_fkey'), 'c',
  'payments.invoice_id ON DELETE CASCADE');

select isnt(
  (select pg_get_constraintdef(oid) from pg_constraint
     where conrelid='public.fee_payments'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%amount > %'),
  null, 'fee_payments has amount > 0 check');

select has_trigger('public', 'fee_invoices', 'fee_invoices_set_updated_at', 'invoices updated_at trigger');
select has_trigger('public', 'fee_plans', 'fee_plans_set_updated_at', 'plans updated_at trigger');

select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='fee_invoices' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'fee_invoices.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
