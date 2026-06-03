begin;
select plan(3);

select has_view('public', 'fee_invoice_balances', 'balances view exists');
select is(
  (select c.reloptions::text from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname='fee_invoice_balances'),
  '{security_invoker=true}', 'view is security_invoker');
select has_column('public', 'fee_invoice_balances', 'balance', 'view exposes balance');

select * from finish();
rollback;
