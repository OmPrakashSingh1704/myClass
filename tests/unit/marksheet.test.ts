import { describe, it, expect } from 'vitest'
import { buildMarksheet, gradeFor } from '@/lib/exams/marksheet'

const subjects = [
  { id: 's1', name: 'Math', max_marks: 100, pass_marks: 33, position: 0 },
  { id: 's2', name: 'Science', max_marks: 50, pass_marks: 17, position: 1 },
]

describe('gradeFor', () => {
  it('bands at boundaries', () => {
    expect(gradeFor(90)).toBe('A'); expect(gradeFor(75)).toBe('B'); expect(gradeFor(60)).toBe('C')
    expect(gradeFor(40)).toBe('D'); expect(gradeFor(39.9)).toBe('F'); expect(gradeFor(null)).toBe('—')
  })
})

describe('buildMarksheet', () => {
  it('computes per-subject pass/fail, totals, %, grade, result', () => {
    const m = buildMarksheet(subjects, [
      { exam_subject_id: 's1', obtained_marks: 80 },  // pass
      { exam_subject_id: 's2', obtained_marks: 10 },  // < pass 17 -> fail
    ])
    expect(m.rows.find((r) => r.id === 's1')).toMatchObject({ obtained: 80, passed: true })
    expect(m.rows.find((r) => r.id === 's2')).toMatchObject({ obtained: 10, passed: false })
    expect(m).toMatchObject({ totalObtained: 90, totalMax: 150, pct: 60, grade: 'C', result: 'Pass' })
  })
  it('unmarked subject counts as 0 and not passed; result Fail below 40%', () => {
    const m = buildMarksheet(subjects, [{ exam_subject_id: 's1', obtained_marks: 50 }])
    const sci = m.rows.find((r) => r.id === 's2')!
    expect(sci.obtained).toBeNull(); expect(sci.passed).toBe(false)
    expect(m).toMatchObject({ totalObtained: 50, totalMax: 150, pct: 33, grade: 'F', result: 'Fail' })
  })
  it('empty exam -> pct null, grade/result dash', () => {
    const m = buildMarksheet([], [])
    expect(m).toMatchObject({ totalMax: 0, pct: null, grade: '—', result: '—' })
  })
})
