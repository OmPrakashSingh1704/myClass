export type AttRow = { status: 'present' | 'absent' | 'late' }
export type FeeRow = { title: string | null; amount: number; paid: number; balance: number; status: string }

export type ReportModel = {
  attendance: { present: number; absent: number; late: number; marked: number; pctPresent: number | null }
  fees: { rows: FeeRow[]; totalAmount: number; totalPaid: number; totalBalance: number }
}

/** Assemble the student report model from raw attendance + fee rows. Pure.
 *  Mirrors what the student-report Edge Function computes. */
export function buildReportModel(attendance: AttRow[], invoices: FeeRow[]): ReportModel {
  const present = attendance.filter((a) => a.status === 'present').length
  const absent = attendance.filter((a) => a.status === 'absent').length
  const late = attendance.filter((a) => a.status === 'late').length
  const marked = present + absent + late
  const sum = (f: (r: FeeRow) => number) => invoices.reduce((n, r) => n + f(r), 0)
  return {
    attendance: { present, absent, late, marked, pctPresent: marked === 0 ? null : Math.round((present / marked) * 100) },
    fees: {
      rows: invoices,
      totalAmount: sum((r) => Number(r.amount)),
      totalPaid: sum((r) => Number(r.paid)),
      totalBalance: sum((r) => Number(r.balance)),
    },
  }
}
