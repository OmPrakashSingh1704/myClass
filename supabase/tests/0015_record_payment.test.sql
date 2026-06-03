begin;
select plan(8);

insert into public.institutes (id, name) values ('e0000000-0000-0000-0000-0000000000e1', 'Inst E');
insert into auth.users (id, email) values
  ('e0000000-0000-0000-0000-00000000aa01', 'adminE@t.dev'),
  ('e0000000-0000-0000-0000-000000000001', 'T1@t.dev'),
  ('e0000000-0000-0000-0000-000000000002', 'T2@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('e0000000-0000-0000-0000-00000000aa01', 'e0000000-0000-0000-0000-0000000000e1', 'admin'),
  ('e0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1', 'teacher'),
  ('e0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-0000000000e1', 'teacher');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000d8', 'e0000000-0000-0000-0000-0000000000e1', 'X'),
  ('00000000-0000-0000-0000-0000000000d9', 'e0000000-0000-0000-0000-0000000000e1', 'Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d8', 'e0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d9', 'e0000000-0000-0000-0000-000000000002');
insert into public.students (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000a8', 'e0000000-0000-0000-0000-0000000000e1', 'S1');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000d8');
insert into public.fee_invoices (id, institute_id, student_id, amount, period_label) values
  ('00000000-0000-0000-0000-00000000a001', 'e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a8', 1000, 'adhoc');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

-- T1 (owns batch X, where S1 is enrolled) records a partial payment
select pg_temp.act('e0000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-0000000000e1','teacher');
select is(
  public.record_payment('00000000-0000-0000-0000-00000000a001', 400, 'cash', null, null) ->> 'status',
  'partial', 'partial payment -> status partial');
select is(
  (public.record_payment('00000000-0000-0000-0000-00000000a001', 600, 'upi', 'TXN9', null) ->> 'status'),
  'paid', 'paying remainder -> status paid');
select is((select count(*)::int from public.fee_payments where invoice_id='00000000-0000-0000-0000-00000000a001'),
  2, 'two payments recorded');
select is((select count(distinct receipt_no)::int from public.fee_payments
  where invoice_id='00000000-0000-0000-0000-00000000a001'), 2, 'two distinct receipt numbers');
-- overpayment rejected (invoice already fully paid)
select throws_ok(
  $r$ select public.record_payment('00000000-0000-0000-0000-00000000a001', 100, 'cash', null, null) $r$,
  'P0001', null, 'overpayment rejected (invoice already paid)');
-- zero amount rejected
select throws_ok(
  $r$ select public.record_payment('00000000-0000-0000-0000-00000000a001', 0, 'cash', null, null) $r$,
  null, null, 'zero amount rejected');

-- T2 (owns batch Y, NOT S1's batch) cannot record a payment on S1's invoice
select pg_temp.act('e0000000-0000-0000-0000-000000000002','e0000000-0000-0000-0000-0000000000e1','teacher');
select throws_ok(
  $r$ select public.record_payment('00000000-0000-0000-0000-00000000a001', 100, 'cash', null, null) $r$,
  '42501', null, 'non-owner teacher cannot record payment');

-- Admin can always record (fresh invoice)
select pg_temp.act('e0000000-0000-0000-0000-00000000aa01','e0000000-0000-0000-0000-0000000000e1','admin');
insert into public.fee_invoices (id, institute_id, student_id, amount, period_label) values
  ('00000000-0000-0000-0000-00000000a002', 'e0000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a8', 500, 'adhoc2');
select is(
  public.record_payment('00000000-0000-0000-0000-00000000a002', 500, 'cash', null, null) ->> 'status',
  'paid', 'admin records full payment');

select * from finish();
rollback;
