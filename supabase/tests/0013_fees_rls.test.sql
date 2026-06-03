begin;
select plan(11);

insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'Inst A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Inst B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000aa01', 'adminA@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e2', 'T2@t.dev'),
  ('b0000000-0000-0000-0000-00000000bb01', 'adminB@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-00000000aa01', 'a0000000-0000-0000-0000-0000000000a1', 'admin'),
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('b0000000-0000-0000-0000-00000000bb01', 'b0000000-0000-0000-0000-0000000000b1', 'admin');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000a1', 'Batch X'),
  ('00000000-0000-0000-0000-0000000000b9', 'a0000000-0000-0000-0000-0000000000a1', 'Batch Y');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000e1'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b9', 'a0000000-0000-0000-0000-0000000000e2');
insert into public.students (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000c8', 'a0000000-0000-0000-0000-0000000000a1', 'Stud X'),
  ('00000000-0000-0000-0000-0000000000c9', 'a0000000-0000-0000-0000-0000000000a1', 'Stud Y');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000b8'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000b9');
insert into public.fee_plans (id, institute_id, name, amount) values
  ('00000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-0000000000a1', 'Monthly', 1000);
insert into public.fee_invoices (id, institute_id, student_id, plan_id, amount, period_label) values
  ('00000000-0000-0000-0000-00000000a001', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000f1', 1000, '2026-06'),
  ('00000000-0000-0000-0000-00000000a002', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000f1', 1000, '2026-06');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('a0000000-0000-0000-0000-0000000000e1','a0000000-0000-0000-0000-0000000000a1','teacher');
select is((select count(*)::int from public.fee_invoices), 1, 'T1 sees only their batch invoice');
select is((select student_id::text from public.fee_invoices), '00000000-0000-0000-0000-0000000000c8', 'T1 sees Stud X invoice');
select is((select count(*)::int from public.fee_plans), 0, 'T1 cannot see fee plans');
select throws_ok(
  $i$ insert into public.fee_invoices (student_id, amount, period_label)
      values ('00000000-0000-0000-0000-0000000000c8', 500, 'adhoc') $i$,
  '42501', null, 'T1 cannot create invoices');
-- Payments are RPC-only: even for an own-batch invoice, a teacher cannot DIRECTLY insert
-- (no insert policy) — this prevents bypassing record_payment's balance/receipt guarantees.
select throws_ok(
  $i$ insert into public.fee_payments (invoice_id, amount, receipt_no)
      values ('00000000-0000-0000-0000-00000000a001', 200, 'R-TST-1') $i$,
  '42501', null, 'T1 cannot directly insert a payment (record_payment RPC only)');

select pg_temp.act('a0000000-0000-0000-0000-00000000aa01','a0000000-0000-0000-0000-0000000000a1','admin');
select is((select count(*)::int from public.fee_invoices), 2, 'Admin A sees all invoices');
select is((select count(*)::int from public.fee_plans), 1, 'Admin A sees the plan');
-- even an admin cannot DIRECTLY insert a payment (record_payment RPC is the only write path)
select throws_ok(
  $i$ insert into public.fee_payments (invoice_id, amount, receipt_no)
      values ('00000000-0000-0000-0000-00000000a001', 100, 'R-ADM-1') $i$,
  '42501', null, 'admin cannot directly insert a payment either (RPC only)');

select pg_temp.act('b0000000-0000-0000-0000-00000000bb01','b0000000-0000-0000-0000-0000000000b1','admin');
select is((select count(*)::int from public.fee_invoices), 0, 'Admin B sees no A invoices');
select is((select count(*)::int from public.fee_plans), 0, 'Admin B sees no A plans');
select is((select count(*)::int from public.fee_payments), 0, 'Admin B sees no A payments');

select * from finish();
rollback;
