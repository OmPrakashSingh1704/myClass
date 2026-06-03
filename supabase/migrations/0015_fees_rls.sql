-- Recursion-safe: can the caller access this invoice's student?
create or replace function public.teacher_can_access_invoice(p_invoice uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.fee_invoices i
    where i.id = p_invoice and public.teacher_can_access_student(i.student_id)
  )
$$;
revoke all on function public.teacher_can_access_invoice(uuid) from public;
grant execute on function public.teacher_can_access_invoice(uuid) to authenticated;

-- FEE_PLANS (admin-only)
alter table public.fee_plans enable row level security;
create policy fee_plans_admin_all on public.fee_plans for all
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin')
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');

-- FEE_INVOICES (admin write; teacher read for own-batch students)
alter table public.fee_invoices enable row level security;
create policy fee_invoices_select on public.fee_invoices for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_student(student_id)));
create policy fee_invoices_insert on public.fee_invoices for insert
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
create policy fee_invoices_update on public.fee_invoices for update
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin')
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
create policy fee_invoices_delete on public.fee_invoices for delete
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');

-- FEE_PAYMENTS (admin full; teacher read+insert for own-batch invoices)
alter table public.fee_payments enable row level security;
create policy fee_payments_select on public.fee_payments for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_invoice(invoice_id)));
create policy fee_payments_insert on public.fee_payments for insert
  with check (institute_id = public.jwt_institute_id()
              and (public.jwt_role() = 'admin' or public.teacher_can_access_invoice(invoice_id)));
create policy fee_payments_update on public.fee_payments for update
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin')
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
create policy fee_payments_delete on public.fee_payments for delete
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');

-- FEE_RECEIPT_COUNTERS: RLS on, no policy -> only SECURITY DEFINER RPC touches it.
alter table public.fee_receipt_counters enable row level security;
