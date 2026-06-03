create view public.fee_invoice_balances
  with (security_invoker = true) as
select
  i.id            as invoice_id,
  i.institute_id  as institute_id,
  i.student_id    as student_id,
  i.plan_id       as plan_id,
  i.title         as title,
  i.amount        as amount,
  i.due_date      as due_date,
  i.period_label  as period_label,
  coalesce(p.paid, 0)                       as paid,
  i.amount - coalesce(p.paid, 0)            as balance,
  case
    when i.amount - coalesce(p.paid, 0) <= 0 then 'paid'
    when coalesce(p.paid, 0) > 0            then 'partial'
    else 'pending'
  end                                       as status,
  (i.amount - coalesce(p.paid, 0) > 0 and i.due_date is not null and i.due_date < current_date) as overdue
from public.fee_invoices i
left join (
  select invoice_id, sum(amount) as paid
  from public.fee_payments
  group by invoice_id
) p on p.invoice_id = i.id;
