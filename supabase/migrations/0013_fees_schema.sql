create type public.fee_period as enum ('one_time', 'monthly', 'quarterly', 'yearly');
create type public.payment_method as enum ('cash', 'upi', 'cheque', 'bank', 'other');

create table public.fee_plans (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  name text not null,
  amount numeric(12,2) not null check (amount >= 0),
  period public.fee_period not null default 'monthly',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger fee_plans_set_updated_at before update on public.fee_plans
  for each row execute function public.set_updated_at();

create table public.fee_invoices (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  plan_id uuid references public.fee_plans(id) on delete set null,
  title text,
  amount numeric(12,2) not null check (amount >= 0),
  due_date date,
  period_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fee_invoices_student_id_idx on public.fee_invoices(student_id);
create index fee_invoices_plan_id_idx on public.fee_invoices(plan_id);
create unique index fee_invoices_plan_period_uniq
  on public.fee_invoices(plan_id, student_id, period_label) where plan_id is not null;
create trigger fee_invoices_set_updated_at before update on public.fee_invoices
  for each row execute function public.set_updated_at();

create table public.fee_payments (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  invoice_id uuid not null references public.fee_invoices(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  method public.payment_method not null default 'cash',
  reference text,
  receipt_no text not null,
  paid_at timestamptz not null default now(),
  recorded_by uuid references public.profiles(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institute_id, receipt_no)
);
create index fee_payments_invoice_id_idx on public.fee_payments(invoice_id);
create trigger fee_payments_set_updated_at before update on public.fee_payments
  for each row execute function public.set_updated_at();

create table public.fee_receipt_counters (
  institute_id uuid primary key references public.institutes(id) on delete cascade,
  next_no int not null default 1
);
