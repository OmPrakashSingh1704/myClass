import { describe, it, expect } from 'vitest'
import { createSqlJsDb } from '@/db/sqljs-db'
import { migrate } from '@/db/migrate'
import { createBatch } from './batches'
import { addStudent } from './students'
import { saveAttendance } from './attendance'
import { createPlan, generateInvoices, listDues, recordPayment } from './fees'
import { getStudentReport } from './reports'

describe('reports repo', () => {
  it('summarises a student attendance + fee ledger', async () => {
    const db = await createSqlJsDb()
    await migrate(db)
    const batch = await createBatch(db, { name: 'X' })
    const s1 = await addStudent(db, batch, {
      name: 'A', roll_no: '1', parent_name: null, father_phone: null, mother_phone: null, photo_path: null,
    })

    await saveAttendance(db, batch, '2026-06-01', { [s1]: 'present' })
    await saveAttendance(db, batch, '2026-06-02', { [s1]: 'absent' })
    await saveAttendance(db, batch, '2026-06-03', { [s1]: 'present' })

    const plan = await createPlan(db, { name: 'Tuition', amount: 100, period: 'monthly' })
    await generateInvoices(db, plan, batch, { dueDate: null, periodLabel: 'June 2026' })
    const inv = (await listDues(db, batch)).find((d) => d.student_id === s1)!
    await recordPayment(db, inv.invoice_id, { amount: 40 })

    const report = await getStudentReport(db, s1)
    expect(report.attendance).toMatchObject({ present: 2, absent: 1, late: 0, marked: 3, pctPresent: 67 })
    expect(report.fees).toHaveLength(1)
    expect(report.fees[0]).toMatchObject({ amount: 100, paid: 40, balance: 60 })
    expect(report.feeTotals).toEqual({ amount: 100, paid: 40, balance: 60 })
  })
})
