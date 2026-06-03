# MyClass Online — Phase 3 (Fees) Design Spec

**Date:** 2026-06-03
**Status:** Approved (design phase)
**Builds on:** Phases 0–2 (foundation, roster, attendance), product spec
`2026-06-02-myclass-online-design.md`.

## Summary

Phase 3 delivers **fees**: reusable fee plans, invoice generation (bulk from a plan, plus ad-hoc),
partial payments with derived status, sequential per-institute receipts, and a dues view. Admins
manage plans and invoices; **owning teachers can record payments and view dues** for students in
their own batches. Reuses the Phase 1/2 ownership model (`teacher_can_access_student`) and the
`SECURITY DEFINER` RPC pattern. No online payment gateway (deferred milestone) — payments are
recorded manually (cash/UPI/cheque/bank).

## Decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Fee model | **Fee plans → generate invoices** (one invoice per student per period) + ad-hoc invoices. |
| Permissions | Admins manage plans/invoices/payments; **owning teachers may record payments and view dues** for students in their batches (not create plans/invoices). |
| Partial payments | **Yes.** Multiple payments sum toward an invoice; status derived `pending → partial → paid`, `overdue` when past due and not fully paid. |
| Invoice status | **Derived**, never stored — computed by a `security_invoker` view + a pure TS helper (avoids staleness; overdue depends on today). |
| Overpayment | **Rejected** — a payment may not exceed the invoice's remaining balance. |
| Receipts | V1 = on-screen **printable** receipt with a **sequential per-institute receipt number**; PDF receipt deferred to Phase 5. |

## Goals

- Define fee plans; bulk-generate invoices for a batch from a plan (idempotent); create ad-hoc invoices.
- Record partial payments with method/reference; reject overpayment; issue sequential receipts.
- Per-student dues (amount/paid/balance/status/overdue) visible to admins (all) and owning teachers
  (their batches).
- Multi-tenant + teacher-ownership isolation, proven by tests.

## Non-Goals (Phase 3)

- Online payment gateway / settlement (Razorpay/Stripe) — later milestone.
- PDF receipts / fee reports — Phase 5 (on-screen printable receipt only here).
- Discounts/scholarships, late fees/fines, tax/GST lines, multi-currency.
- Refunds / credit notes (overpayment is simply rejected in V1).
- Automatic recurring invoice scheduling (generation is an explicit admin action per period).
- Notifying parents of dues (that's Phase 4 push).

## Data Model

All tables include `institute_id` (FK → `institutes`, cascade, default `jwt_institute_id()`) and
`created_at`/`updated_at` with the shared `set_updated_at()` trigger.

- **`fee_plans`** — `id`, `institute_id`, `name` (not null), `amount` `numeric(12,2)` not null
  (check `amount >= 0`), `period` enum `fee_period` (`one_time|monthly|quarterly|yearly`),
  `created_by` (→ profiles, null on delete).
- **`fee_invoices`** — `id`, `institute_id`, `student_id` (→ students, cascade),
  `plan_id` (→ fee_plans, null on delete; null = ad-hoc), `title` (text), `amount` `numeric(12,2)`
  not null (check `amount >= 0`), `due_date` (date), `period_label` (text, e.g. `2026-06`).
  Partial-unique index `(plan_id, student_id, period_label) where plan_id is not null` — the
  idempotency key for plan generation.
- **`fee_payments`** — `id`, `institute_id`, `invoice_id` (→ fee_invoices, cascade),
  `amount` `numeric(12,2)` not null (check `amount > 0`), `method` enum `payment_method`
  (`cash|upi|cheque|bank|other`), `reference` (text, nullable), `receipt_no` (text not null),
  `paid_at` (timestamptz default now()), `recorded_by` (→ profiles, null on delete), `note` (text).
  Unique `(institute_id, receipt_no)`.
- **`fee_receipt_counters`** — `institute_id` (pk → institutes, cascade), `next_no` int not null
  default 1. One row per institute; incremented atomically when a receipt is issued.
- New enums: `fee_period` and `payment_method`.
- Indexes: `fee_invoices(student_id)`, `fee_invoices(plan_id)`, `fee_payments(invoice_id)`.

## Derived Status — `fee_invoice_balances` view

Created `with (security_invoker = true)` so the querying user's RLS on `fee_invoices`/`fee_payments`
applies (a plain view would run as owner and **bypass RLS** — the key Supabase gotcha). Columns per
invoice: `invoice_id`, `institute_id`, `student_id`, `amount`, `due_date`, `period_label`,
`paid` (`coalesce(sum(payments.amount), 0)`), `balance` (`amount - paid`),
`status` (`balance <= 0 → 'paid'`, `paid > 0 → 'partial'`, else `'pending'`),
`overdue` (boolean: `balance > 0 and due_date < current_date`).

A pure TS helper `lib/fees/status.ts` exposes the same derivation for any client-side formatting and
is unit-tested (it is the source of truth for the status thresholds; the view mirrors it).

## RLS Model

Reuses `jwt_institute_id()`, `jwt_role()`, `teacher_can_access_student(uuid)` (Phase 1). A new
recursion-safe helper scopes payments by their invoice's student:

- **`teacher_can_access_invoice(p_invoice uuid) returns boolean`** — `SECURITY DEFINER`, `stable`,
  `set search_path = ''`: true if the invoice's `student_id` is accessible to `auth.uid()` (joins
  `fee_invoices` → reuses the enrollment/ownership check). Granted to `authenticated`.

**`fee_plans`** — admin-only: SELECT/INSERT/UPDATE/DELETE require
`institute_id = jwt_institute_id()` AND `jwt_role() = 'admin'`.

**`fee_invoices`**
- SELECT: `institute_id = jwt_institute_id()` AND (`admin` OR `teacher_can_access_student(student_id)`).
- INSERT/UPDATE/DELETE: `institute_id = jwt_institute_id()` AND `jwt_role() = 'admin'`
  (teachers never create/edit invoices; generation is via the admin-only RPC).

**`fee_payments`**
- SELECT: `institute_id = jwt_institute_id()` AND (`admin` OR `teacher_can_access_invoice(invoice_id)`).
- INSERT: **no direct-insert policy** — payments are created ONLY through the `record_payment`
  `SECURITY DEFINER` RPC (which bypasses RLS). This is deliberate: a direct insert would bypass the
  RPC's overpayment rejection, sequential receipt numbering, and `recorded_by` integrity. Both admins
  and owning teachers record payments via the RPC (it checks admin-or-owning-teacher itself).
  (Found in adversarial review: a direct teacher insert allowed a 999,999 overpayment + forged
  receipt_no — closed by removing the policy.)
- UPDATE/DELETE: admin-only (recorded payments are immutable to teachers; corrections by admin).

**`fee_receipt_counters`** — no direct policy needed for app users; only the `record_payment`
`SECURITY DEFINER` RPC touches it (RLS enabled, no permissive policy → direct access denied).

**Isolation test matrix (gate):** cross-tenant (institute A vs B, all fee tables) + teacher-vs-teacher
(T1 owns batch X, T2 owns batch Y; T1 cannot see/pay invoices of students only in Y) + admin sees all
+ teacher cannot create/edit invoices or fee plans.

## RPCs

- **`generate_invoices(p_plan_id uuid, p_batch_id uuid, p_due_date date, p_period_label text) returns jsonb`**,
  `SECURITY DEFINER`, `set search_path = public`. Guards: caller is an **admin** of the plan's/batch's
  institute; plan and batch belong to that institute. Creates one invoice per student **enrolled** in
  `p_batch_id` (title from plan name, amount from plan, the given due_date/period_label), **skipping**
  students who already have an invoice for `(plan_id, student_id, period_label)` (idempotent via the
  partial-unique index / `on conflict do nothing`). Returns `{created, skipped}`.

- **`record_payment(p_invoice_id uuid, p_amount numeric, p_method text, p_reference text, p_note text) returns jsonb`**,
  `SECURITY DEFINER`, `set search_path = public`. Guards: caller authenticated with a profile; invoice
  in caller's institute; caller is **admin OR a teacher who can access the invoice's student** (else
  `42501`). Validates `p_amount > 0` and `p_amount <= remaining balance` (else raise; overpayment
  rejected). Atomically: `insert into fee_receipt_counters (institute_id) values (inst) on conflict
  do nothing`; `update fee_receipt_counters set next_no = next_no + 1 ... returning` the number (row
  lock serializes concurrent receipts); insert the payment with `receipt_no` formatted from that
  number (e.g. zero-padded). Returns `{payment_id, receipt_no, paid, balance, status}`.

Both granted to `authenticated`; both are the intended write paths (the RLS above backstops direct
writes, but the receipt counter is only reachable through `record_payment`).

## UI (under dashboard; reuses the minimal inline style)

- **`/dashboard/fees`** (admin only) — list/create/edit fee plans; a **Generate invoices** form
  (select plan + batch + due date + period label) calling `generate_invoices`, showing the
  `{created, skipped}` summary. Linked from the dashboard for admins.
- **Batch fees** — `/dashboard/batches/[batchId]/fees`: per-student dues table from
  `fee_invoice_balances` (amount / paid / balance / status / overdue), with a **Record payment**
  action (admin + owning teacher) calling `record_payment`, and a row to view each payment's
  **printable receipt**. Teachers reach this only for batches they own (RLS-scoped).
- **Receipt** — `/dashboard/receipts/[paymentId]` (or a print view): institute name, student,
  invoice, amount, method, reference, receipt_no, date — styled for browser printing.
- Server components fetch via RLS-scoped queries / the view; mutations via the browser client + RPCs.

## Testing

- **pgTAP schema:** tables/enums, the partial-unique idempotency index, payment `amount > 0` check,
  `(institute_id, receipt_no)` unique, FK cascades, updated_at triggers, the view exists and is
  `security_invoker`, RPCs + `teacher_can_access_invoice` exist.
- **pgTAP RLS isolation (priority):** cross-tenant + teacher-vs-teacher on plans/invoices/payments;
  teacher cannot read another batch's invoices, cannot create/edit invoices or plans, but **can**
  record a payment for an own-batch student's invoice; `generate_invoices` rejects non-admin;
  `record_payment` rejects a non-owner teacher and rejects overpayment; receipt numbers increment.
- **Unit:** `lib/fees/status.ts` — pending/partial/paid thresholds, overdue logic, balance math.
- **E2E:** admin creates a plan → generates invoices for a batch → records a partial payment (status
  `partial`, dues reflect balance) → records the remainder (status `paid`); a receipt is viewable.

## Reuse / Notes

- New tables follow the Phase 0–2 recipe; migrations continue at `0013+`, pgTAP tests at `0012+`.
- `teacher_can_access_student` (Phase 1) + new `teacher_can_access_invoice` are the reusable
  ownership predicates; both `SECURITY DEFINER` to avoid policy recursion.
- `record_payment`/`generate_invoices` mirror the "single ownership check then atomic write" pattern
  from `import_students`/`save_attendance`.
- The `with (security_invoker = true)` view is the reusable pattern for any later derived/reporting
  view (Phase 5) so RLS is not bypassed.

## Open Questions / Deferred

- Receipt number format (e.g. `R-000123` vs `R-2026-000123`) — default zero-padded per-institute
  sequence; revisit if a financial-year reset is needed.
- Discounts, late fees, GST/tax lines, refunds/credit notes — deferred.
- Recurring auto-generation (cron) — generation stays a manual admin action in V1.
- **Cross-tenant FK references (minor integrity, raised in review):** an admin could create an
  invoice/payment referencing a student/invoice from another tenant (the FKs don't enforce
  same-`institute_id`). Not a read/escalation path (RLS still gates visibility), but a dangling-
  reference integrity gap that also exists for enrollments etc. Harden later with a same-tenant
  check (trigger/validating helper) across these FKs.
