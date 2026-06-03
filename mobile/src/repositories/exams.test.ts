import { describe, it, expect } from 'vitest'
import { createSqlJsDb } from '@/db/sqljs-db'
import { migrate } from '@/db/migrate'
import type { Db } from '@/db/types'
import { createBatch } from './batches'
import { addStudent } from './students'
import {
  createTemplate, createExam, listExamSubjects, saveMarks, getMarks,
} from './exams'
import { buildMarksheet, gradeFor } from '@/lib/marksheet'

async function setup() {
  const db: Db = await createSqlJsDb()
  await migrate(db)
  const batch = await createBatch(db, { name: 'X' })
  const blank = { parent_name: null, father_phone: null, mother_phone: null, photo_path: null }
  const s1 = await addStudent(db, batch, { name: 'A', roll_no: '1', ...blank })
  const tpl = await createTemplate(db, 'Term 1', [
    { name: 'Math', max_marks: 100, pass_marks: 33 },
    { name: 'Science', max_marks: 50, pass_marks: 17 },
  ])
  return { db, batch, s1, tpl }
}

describe('gradeFor', () => {
  it('bands at boundaries', () => {
    expect(gradeFor(90)).toBe('A')
    expect(gradeFor(75)).toBe('B')
    expect(gradeFor(60)).toBe('C')
    expect(gradeFor(40)).toBe('D')
    expect(gradeFor(39.9)).toBe('F')
    expect(gradeFor(null)).toBe('—')
  })
})

describe('exams repo', () => {
  it('snapshots template subjects into the exam', async () => {
    const { db, batch, tpl } = await setup()
    const exam = await createExam(db, { templateId: tpl, batchId: batch, name: 'Unit 1', examDate: null })
    const subs = await listExamSubjects(db, exam)
    expect(subs).toHaveLength(2)
    expect(subs.find((s) => s.name === 'Math')).toMatchObject({ max_marks: 100, pass_marks: 33 })
  })

  it('saveMarks upserts, clears, and skips out-of-range / non-enrolled', async () => {
    const { db, batch, s1, tpl } = await setup()
    const exam = await createExam(db, { templateId: tpl, batchId: batch, name: 'Unit 1', examDate: null })
    const [math, science] = await listExamSubjects(db, exam)

    const r1 = await saveMarks(db, exam, [
      { studentId: s1, examSubjectId: math.id, obtained: 80 },
      { studentId: s1, examSubjectId: science.id, obtained: 999 }, // over max → skipped
      { studentId: 'ghost', examSubjectId: math.id, obtained: 10 }, // not enrolled → skipped
    ])
    expect(r1).toEqual({ saved: 1, cleared: 0, skipped: 2 })

    // build marksheet from saved marks
    const ms = buildMarksheet(
      await listExamSubjects(db, exam),
      (await getMarks(db, exam)).map((m) => ({ exam_subject_id: m.exam_subject_id, obtained_marks: m.obtained_marks })),
    )
    expect(ms).toMatchObject({ totalObtained: 80, totalMax: 150, pct: 53, grade: 'D', result: 'Pass' })

    // clear the math mark
    const r2 = await saveMarks(db, exam, [{ studentId: s1, examSubjectId: math.id, obtained: null }])
    expect(r2).toEqual({ saved: 0, cleared: 1, skipped: 0 })
    expect(await getMarks(db, exam)).toHaveLength(0)
  })
})
