import type { Db } from '@/db/types'

export type ReportData = {
  attendance: { present: number; absent: number; late: number; marked: number; pctPresent: number | null }
  fees: { title: string | null; amount: number; paid: number; balance: number }[]
  feeTotals: { amount: number; paid: number; balance: number }
}

/** Gather a student's overall attendance summary + fee ledger (across all their batches). */
export async function getStudentReport(db: Db, studentId: string): Promise<ReportData> {
  const a = (
    await db.query<{ present: number; absent: number; late: number }>(
      `select
         coalesce(sum(case when status = 'present' then 1 else 0 end), 0) as present,
         coalesce(sum(case when status = 'absent'  then 1 else 0 end), 0) as absent,
         coalesce(sum(case when status = 'late'    then 1 else 0 end), 0) as late
       from attendance_records where student_id = ?`,
      [studentId],
    )
  )[0]
  const present = Number(a?.present ?? 0)
  const absent = Number(a?.absent ?? 0)
  const late = Number(a?.late ?? 0)
  const marked = present + absent + late
  const attendance = {
    present, absent, late, marked,
    pctPresent: marked === 0 ? null : Math.round((present / marked) * 100),
  }

  const feeRows = await db.query<{ title: string | null; amount: number; paid: number }>(
    `select i.title, i.amount,
       coalesce((select sum(p.amount) from fee_payments p where p.invoice_id = i.id), 0) as paid
     from fee_invoices i where i.student_id = ? order by i.created_at`,
    [studentId],
  )
  const fees = feeRows.map((f) => {
    const amount = Number(f.amount)
    const paid = Number(f.paid)
    return { title: f.title, amount, paid, balance: Math.round((amount - paid) * 100) / 100 }
  })
  const feeTotals = fees.reduce(
    (t, f) => ({ amount: t.amount + f.amount, paid: t.paid + f.paid, balance: t.balance + f.balance }),
    { amount: 0, paid: 0, balance: 0 },
  )
  return { attendance, fees, feeTotals }
}
