import { describe, it, expect } from 'vitest'
import { buildReportModel } from '@/lib/reports/student-report'

describe('buildReportModel', () => {
  it('summarizes attendance and totals the fee ledger', () => {
    const m = buildReportModel(
      [{ status: 'present' }, { status: 'present' }, { status: 'absent' }, { status: 'late' }],
      [
        { title: 'June', amount: 1000, paid: 1000, balance: 0, status: 'paid' },
        { title: 'July', amount: 1000, paid: 400, balance: 600, status: 'partial' },
      ],
    )
    expect(m.attendance).toMatchObject({ present: 2, absent: 1, late: 1, marked: 4, pctPresent: 50 })
    expect(m.fees).toMatchObject({ totalAmount: 2000, totalPaid: 1400, totalBalance: 600 })
    expect(m.fees.rows.length).toBe(2)
  })
  it('handles no attendance (pctPresent null) and no fees', () => {
    const m = buildReportModel([], [])
    expect(m.attendance.pctPresent).toBeNull()
    expect(m.fees).toMatchObject({ totalAmount: 0, totalPaid: 0, totalBalance: 0 })
  })
})
