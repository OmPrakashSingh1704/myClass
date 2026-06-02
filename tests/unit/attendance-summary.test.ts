import { describe, it, expect } from 'vitest'
import { buildConsolidated, buildRegisterMatrix, type Sess, type Rec, type Stu } from '@/lib/attendance/summary'

const students: Stu[] = [{ id: 's1', name: 'Asha' }, { id: 's2', name: 'Ben' }]
const sessions: Sess[] = [{ id: 'd1', date: '2026-06-02' }, { id: 'd2', date: '2026-06-01' }]
const records: Rec[] = [
  { session_id: 'd1', student_id: 's1', status: 'present' },
  { session_id: 'd2', student_id: 's1', status: 'absent' },
  { session_id: 'd1', student_id: 's2', status: 'late' },
]

describe('buildConsolidated', () => {
  it('counts P/A/L per student and % present over marked sessions', () => {
    const c = buildConsolidated(sessions, records, students)
    expect(c.find((r) => r.id === 's1')).toMatchObject({ present: 1, absent: 1, late: 0, marked: 2, pctPresent: 50 })
    expect(c.find((r) => r.id === 's2')).toMatchObject({ present: 0, absent: 0, late: 1, marked: 1, pctPresent: 0 })
  })
  it('pctPresent is null when a student has no marked sessions', () => {
    const c = buildConsolidated(sessions, [], students)
    expect(c[0].pctPresent).toBeNull()
  })
})

describe('buildRegisterMatrix', () => {
  it('orders dates ascending and fills P/A/L/blank cells', () => {
    const m = buildRegisterMatrix(sessions, records, students)
    expect(m.dates).toEqual(['2026-06-01', '2026-06-02'])
    const asha = m.rows.find((r) => r.student.id === 's1')!
    expect(asha.cells).toEqual(['A', 'P'])
    const ben = m.rows.find((r) => r.student.id === 's2')!
    expect(ben.cells).toEqual(['', 'L'])
  })
})
