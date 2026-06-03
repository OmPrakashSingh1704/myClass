import { describe, it, expect } from 'vitest'
import { createSqlJsDb } from '@/db/sqljs-db'
import { migrate } from '@/db/migrate'
import type { Db } from '@/db/types'
import { createBatch } from './batches'
import { addStudent } from './students'
import { createPlan, generateInvoices, listDues, recordPayment } from './fees'

async function setup(): Promise<{ db: Db; batch: string; plan: string }> {
  const db = await createSqlJsDb()
  await migrate(db)
  const batch = await createBatch(db, { name: 'X' })
  const blank = { parent_name: null, father_phone: null, mother_phone: null, photo_path: null }
  await addStudent(db, batch, { name: 'A', roll_no: '1', ...blank })
  await addStudent(db, batch, { name: 'B', roll_no: '2', ...blank })
  const plan = await createPlan(db, { name: 'Tuition', amount: 100, period: 'monthly' })
  return { db, batch, plan }
}

describe('fees repo', () => {
  it('generates invoices per enrolled student and is idempotent by period', async () => {
    const { db, batch, plan } = await setup()
    const r1 = await generateInvoices(db, plan, batch, { dueDate: '2026-06-30', periodLabel: 'June 2026' })
    expect(r1).toEqual({ created: 2, skipped: 0 })
    const r2 = await generateInvoices(db, plan, batch, { dueDate: '2026-06-30', periodLabel: 'June 2026' })
    expect(r2).toEqual({ created: 0, skipped: 2 })
    const dues = await listDues(db, batch)
    expect(dues).toHaveLength(2)
    expect(dues[0]).toMatchObject({ amount: 100, paid: 0, balance: 100, status: 'pending' })
  })

  it('records partial then full payment with sequential receipts; rejects overpay', async () => {
    const { db, batch, plan } = await setup()
    await generateInvoices(db, plan, batch, { dueDate: null, periodLabel: 'June 2026' })
    const inv = (await listDues(db, batch))[0]

    const p1 = await recordPayment(db, inv.invoice_id, { amount: 40 })
    expect(p1.receipt_no).toBe('R-1')
    let after = (await listDues(db, batch)).find((d) => d.invoice_id === inv.invoice_id)!
    expect(after).toMatchObject({ paid: 40, balance: 60, status: 'partial' })

    await expect(recordPayment(db, inv.invoice_id, { amount: 70 })).rejects.toThrow(/exceeds balance/)

    const p2 = await recordPayment(db, inv.invoice_id, { amount: 60 })
    expect(p2.receipt_no).toBe('R-2')
    after = (await listDues(db, batch)).find((d) => d.invoice_id === inv.invoice_id)!
    expect(after).toMatchObject({ paid: 100, balance: 0, status: 'paid' })
  })
})
