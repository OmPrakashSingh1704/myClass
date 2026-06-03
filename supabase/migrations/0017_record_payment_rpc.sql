create or replace function public.record_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_method text,
  p_reference text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  inst uuid;
  caller_role text;
  v_inv record;
  v_paid numeric;
  v_balance numeric;
  v_no int;
  v_receipt text;
  v_payment_id uuid;
  v_status text;
begin
  if caller is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select institute_id, role::text into inst, caller_role from public.profiles where id = caller;
  if inst is null then raise exception 'no profile' using errcode = '42501'; end if;

  -- FOR UPDATE locks the invoice row so concurrent payments serialize (prevents two
  -- simultaneous payments both passing the balance check and overpaying).
  select * into v_inv from public.fee_invoices where id = p_invoice_id for update;
  if v_inv is null or v_inv.institute_id <> inst then
    raise exception 'invoice not in your institute' using errcode = '42501';
  end if;

  if caller_role <> 'admin'
     and not public.teacher_can_access_student(v_inv.student_id) then
    raise exception 'you cannot record payments for this invoice' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive' using errcode = '22023';
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.fee_payments where invoice_id = p_invoice_id;
  v_balance := v_inv.amount - v_paid;
  if p_amount > v_balance then
    raise exception 'amount exceeds remaining balance (%)', v_balance using errcode = 'P0001';
  end if;

  insert into public.fee_receipt_counters (institute_id) values (inst)
    on conflict (institute_id) do nothing;
  update public.fee_receipt_counters set next_no = next_no + 1
    where institute_id = inst returning next_no - 1 into v_no;
  v_receipt := 'R-' || lpad(v_no::text, 6, '0');

  insert into public.fee_payments (institute_id, invoice_id, amount, method, reference, receipt_no, recorded_by, note)
  values (inst, p_invoice_id, p_amount,
          coalesce(nullif(p_method,'')::public.payment_method, 'cash'),
          nullif(p_reference,''), v_receipt, caller, nullif(p_note,''))
  returning id into v_payment_id;

  v_paid := v_paid + p_amount;
  v_balance := v_inv.amount - v_paid;
  v_status := case when v_balance <= 0 then 'paid' when v_paid > 0 then 'partial' else 'pending' end;

  return jsonb_build_object('payment_id', v_payment_id, 'receipt_no', v_receipt,
                            'paid', v_paid, 'balance', v_balance, 'status', v_status);
end $$;

revoke all on function public.record_payment(uuid, numeric, text, text, text) from public;
grant execute on function public.record_payment(uuid, numeric, text, text, text) to authenticated;
