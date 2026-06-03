import type { Db } from '@/db/types'
import { newId } from '@/db/id'
import { deriveInvoiceStatus, type InvoiceStatus } from '@/lib/fees'

export type FeePeriod = 'one_time' | 'monthly' | 'quarterly' | 'yearly'
export type FeePlan = { id: string; name: string; amount: number; period: FeePeriod }

export async function listPlans(db: Db): Promise<FeePlan[]> {
  return db.query<FeePlan>('select id, name, amount, period from fee_plans order by name')
}

export async function createPlan(db: Db, input: { name: string; amount: number; period: FeePeriod }): Promise<string> {
  const id = newId()
  await db.run('insert into fee_plans (id, name, amount, period) values (?, ?, ?, ?)', [
    id, input.name.trim(), input.amount, input.period,
  ])
  return id
}

export async function deletePlan(db: Db, id: string): Promise<void> {
  await db.run('delete from fee_plans where id = ?', [id])
}

/** Create one invoice per enrolled student for (plan, period). Idempotent by (plan, student, period). */
export async function generateInvoices(
  db: Db, planId: string, batchId: string, opts: { dueDate: string | null; periodLabel: string },
): Promise<{ created: number; skipped: number }> {
  const periodLabel = opts.periodLabel.trim()
  if (!periodLabel) throw new Error('Period label is required')
  const plan = (await db.query<FeePlan>('select id, name, amount, period from fee_plans where id = ?', [planId]))[0]
  if (!plan) throw new Error('Plan not found')

  const students = await db.query<{ student_id: string }>(
    'select student_id from enrollments where batch_id = ?',
    [batchId],
  )

  let created = 0
  let skipped = 0
  for (const { student_id } of students) {
    const exists = await db.query<{ id: string }>(
      'select id from fee_invoices where plan_id = ? and student_id = ? and period_label = ?',
      [planId, student_id, periodLabel],
    )
    if (exists[0]) {
      skipped++
      continue
    }
    await db.run(
      `insert into fee_invoices (id, student_id, plan_id, title, amount, due_date, period_label)
       values (?, ?, ?, ?, ?, ?, ?)`,
      [newId(), student_id, planId, plan.name, plan.amount, opts.dueDate, periodLabel],
    )
    created++
  }
  return { created, skipped }
}

export type Due = {
  invoice_id: string
  student_id: string
  student_name: string
  father_phone: string | null
  mother_phone: string | null
  title: string | null
  amount: number
  due_date: string | null
  paid: number
  balance: number
  status: InvoiceStatus
  overdue: boolean
}

/** Invoices for students enrolled in a batch, with paid total + derived status. */
export async function listDues(db: Db, batchId: string): Promise<Due[]> {
  const rows = await db.query<{
    invoice_id: string; student_id: string; student_name: string
    father_phone: string | null; mother_phone: string | null
    title: string | null; amount: number; due_date: string | null; paid: number
  }>(
    `select i.id as invoice_id, i.student_id, s.name as student_name, s.father_phone, s.mother_phone,
       i.title, i.amount, i.due_date,
       coalesce((select sum(p.amount) from fee_payments p where p.invoice_id = i.id), 0) as paid
     from fee_invoices i
     join students s on s.id = i.student_id
     join enrollments e on e.student_id = i.student_id and e.batch_id = ?
     order by s.name, i.created_at`,
    [batchId],
  )
  return rows.map((r) => {
    const d = deriveInvoiceStatus(Number(r.amount), Number(r.paid), r.due_date)
    return { ...r, amount: Number(r.amount), paid: Number(r.paid), ...d }
  })
}

export type Payment = {
  id: string; invoice_id: string; amount: number; method: string; reference: string | null
  receipt_no: string; paid_at: string; note: string | null
}

/** Record a payment against an invoice. Rejects overpayment; allocates a sequential receipt number. */
export async function recordPayment(
  db: Db, invoiceId: string, input: { amount: number; method?: string; reference?: string | null; note?: string | null },
): Promise<{ receipt_no: string; paymentId: string }> {
  if (!(input.amount > 0)) throw new Error('Amount must be greater than zero')
  const inv = (await db.query<{ amount: number }>('select amount from fee_invoices where id = ?', [invoiceId]))[0]
  if (!inv) throw new Error('Invoice not found')
  const paidRow = await db.query<{ paid: number }>(
    'select coalesce(sum(amount), 0) as paid from fee_payments where invoice_id = ?',
    [invoiceId],
  )
  const balance = Math.round((Number(inv.amount) - Number(paidRow[0]?.paid ?? 0)) * 100) / 100
  if (input.amount > balance + 0.001) throw new Error(`Payment exceeds balance (${balance.toFixed(2)})`)

  const counter = await db.query<{ next_no: number }>('select next_no from fee_receipt_counter where id = 1')
  const n = counter[0]?.next_no ?? 1
  const receipt_no = `R-${n}`
  const paymentId = newId()
  await db.run('update fee_receipt_counter set next_no = next_no + 1 where id = 1')
  await db.run(
    `insert into fee_payments (id, invoice_id, amount, method, reference, receipt_no, note)
     values (?, ?, ?, ?, ?, ?, ?)`,
    [paymentId, invoiceId, input.amount, input.method ?? 'cash', input.reference ?? null, receipt_no, input.note ?? null],
  )
  return { receipt_no, paymentId }
}

/** A payment with its invoice + student for a printable receipt. */
export async function getReceipt(db: Db, paymentId: string): Promise<
  (Payment & { student_name: string; invoice_title: string | null; invoice_amount: number }) | null
> {
  const rows = await db.query<Payment & { student_name: string; invoice_title: string | null; invoice_amount: number }>(
    `select p.id, p.invoice_id, p.amount, p.method, p.reference, p.receipt_no, p.paid_at, p.note,
       s.name as student_name, i.title as invoice_title, i.amount as invoice_amount
     from fee_payments p
     join fee_invoices i on i.id = p.invoice_id
     join students s on s.id = i.student_id
     where p.id = ?`,
    [paymentId],
  )
  return rows[0] ?? null
}
