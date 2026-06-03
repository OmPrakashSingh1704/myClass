begin;
select plan(6);

insert into public.institutes (id, name) values ('d0000000-0000-0000-0000-0000000000d1', 'Inst D');
insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-00000000aa01', 'adminD@t.dev'),
  ('d0000000-0000-0000-0000-0000000000e1', 'T1@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('d0000000-0000-0000-0000-00000000aa01', 'd0000000-0000-0000-0000-0000000000d1', 'admin'),
  ('d0000000-0000-0000-0000-0000000000e1', 'd0000000-0000-0000-0000-0000000000d1', 'teacher');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000d8', 'd0000000-0000-0000-0000-0000000000d1', 'D Batch');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d8', 'd0000000-0000-0000-0000-0000000000e1');
insert into public.students (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000a8', 'd0000000-0000-0000-0000-0000000000d1', 'S1'),
  ('00000000-0000-0000-0000-0000000000a9', 'd0000000-0000-0000-0000-0000000000d1', 'S2');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000d8'),
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-0000000000d8');
insert into public.fee_plans (id, institute_id, name, amount, period) values
  ('00000000-0000-0000-0000-0000000000f1', 'd0000000-0000-0000-0000-0000000000d1', 'Monthly', 1500, 'monthly');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

select pg_temp.act('d0000000-0000-0000-0000-00000000aa01','d0000000-0000-0000-0000-0000000000d1','admin');
select is(
  public.generate_invoices('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d8',
    date '2026-06-30', '2026-06') ->> 'created', '2', 'creates 2 invoices');
select is((select count(*)::int from public.fee_invoices where plan_id='00000000-0000-0000-0000-0000000000f1'),
  2, '2 invoices persisted');
select is((select amount::int from public.fee_invoices where student_id='00000000-0000-0000-0000-0000000000a8'),
  1500, 'invoice amount from plan');
select is(
  public.generate_invoices('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d8',
    date '2026-06-30', '2026-06') ->> 'skipped', '2', 're-run skips existing (idempotent)');

-- blank period_label rejected (it's the idempotency key for plan invoices)
select throws_ok(
  $r$ select public.generate_invoices('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d8',
        date '2026-06-30', '') $r$,
  '22023', null, 'blank period_label rejected');

select pg_temp.act('d0000000-0000-0000-0000-0000000000e1','d0000000-0000-0000-0000-0000000000d1','teacher');
select throws_ok(
  $r$ select public.generate_invoices('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d8',
        date '2026-06-30', '2026-06') $r$,
  '42501', null, 'teacher cannot generate invoices');

select * from finish();
rollback;
