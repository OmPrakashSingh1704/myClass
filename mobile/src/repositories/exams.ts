import type { Db } from '@/db/types'
import { newId } from '@/db/id'

export type Template = { id: string; name: string }
export type SubjectInput = { name: string; max_marks: number; pass_marks: number }
export type TemplateSubject = SubjectInput & { id: string; position: number }
export type Exam = { id: string; name: string; exam_date: string | null; batch_id: string }
export type ExamSubject = { id: string; name: string; max_marks: number; pass_marks: number; position: number }
export type Mark = { exam_subject_id: string; student_id: string; obtained_marks: number }

export async function listTemplates(db: Db): Promise<Template[]> {
  return db.query<Template>('select id, name from marksheet_templates order by name')
}

export async function getTemplateSubjects(db: Db, templateId: string): Promise<TemplateSubject[]> {
  return db.query<TemplateSubject>(
    'select id, name, max_marks, pass_marks, position from template_subjects where template_id = ? order by position',
    [templateId],
  )
}

export async function createTemplate(db: Db, name: string, subjects: SubjectInput[]): Promise<string> {
  const id = newId()
  await db.run('insert into marksheet_templates (id, name) values (?, ?)', [id, name.trim()])
  let pos = 0
  for (const s of subjects) {
    if (!s.name.trim()) continue
    await db.run(
      'insert into template_subjects (id, template_id, name, max_marks, pass_marks, position) values (?, ?, ?, ?, ?, ?)',
      [newId(), id, s.name.trim(), s.max_marks, s.pass_marks, pos++],
    )
  }
  return id
}

export async function deleteTemplate(db: Db, id: string): Promise<void> {
  await db.run('delete from marksheet_templates where id = ?', [id])
}

export async function listExams(db: Db, batchId: string): Promise<Exam[]> {
  return db.query<Exam>(
    'select id, name, exam_date, batch_id from exams where batch_id = ? order by created_at desc',
    [batchId],
  )
}

export async function getExam(db: Db, examId: string): Promise<Exam | null> {
  const rows = await db.query<Exam>('select id, name, exam_date, batch_id from exams where id = ?', [examId])
  return rows[0] ?? null
}

export async function listExamSubjects(db: Db, examId: string): Promise<ExamSubject[]> {
  return db.query<ExamSubject>(
    'select id, name, max_marks, pass_marks, position from exam_subjects where exam_id = ? order by position',
    [examId],
  )
}

/** Create an exam for a batch and SNAPSHOT the template's subjects into exam_subjects. */
export async function createExam(
  db: Db, input: { templateId: string; batchId: string; name: string; examDate: string | null },
): Promise<string> {
  const examId = newId()
  await db.run(
    'insert into exams (id, template_id, batch_id, name, exam_date) values (?, ?, ?, ?, ?)',
    [examId, input.templateId, input.batchId, input.name.trim(), input.examDate],
  )
  const subs = await getTemplateSubjects(db, input.templateId)
  for (const s of subs) {
    await db.run(
      'insert into exam_subjects (id, exam_id, name, max_marks, pass_marks, position) values (?, ?, ?, ?, ?, ?)',
      [newId(), examId, s.name, s.max_marks, s.pass_marks, s.position],
    )
  }
  return examId
}

export async function getMarks(db: Db, examId: string): Promise<Mark[]> {
  return db.query<Mark>(
    'select exam_subject_id, student_id, obtained_marks from marks where exam_id = ?',
    [examId],
  )
}

export type SaveMarkRow = { studentId: string; examSubjectId: string; obtained: number | null }

/** Upsert/clear marks for an exam. Skips: subject not in exam, student not enrolled, out-of-range. */
export async function saveMarks(
  db: Db, examId: string, rows: SaveMarkRow[],
): Promise<{ saved: number; cleared: number; skipped: number }> {
  const exam = await getExam(db, examId)
  if (!exam) throw new Error('Exam not found')
  const subjects = await listExamSubjects(db, examId)
  const maxBySubject = new Map(subjects.map((s) => [s.id, Number(s.max_marks)]))
  const enrolledRows = await db.query<{ student_id: string }>(
    'select student_id from enrollments where batch_id = ?',
    [exam.batch_id],
  )
  const enrolled = new Set(enrolledRows.map((e) => e.student_id))

  let saved = 0
  let cleared = 0
  let skipped = 0
  for (const r of rows) {
    if (!maxBySubject.has(r.examSubjectId) || !enrolled.has(r.studentId)) {
      skipped++
      continue
    }
    const existing = await db.query<{ id: string }>(
      'select id from marks where exam_subject_id = ? and student_id = ?',
      [r.examSubjectId, r.studentId],
    )
    if (r.obtained == null) {
      if (existing[0]) {
        await db.run('delete from marks where id = ?', [existing[0].id])
        cleared++
      }
      continue
    }
    const max = maxBySubject.get(r.examSubjectId)!
    if (!(r.obtained >= 0) || r.obtained > max) {
      skipped++
      continue
    }
    if (existing[0]) {
      await db.run('update marks set obtained_marks = ? where id = ?', [r.obtained, existing[0].id])
    } else {
      await db.run(
        'insert into marks (id, exam_id, exam_subject_id, student_id, obtained_marks) values (?, ?, ?, ?, ?)',
        [newId(), examId, r.examSubjectId, r.studentId, r.obtained],
      )
    }
    saved++
  }
  return { saved, cleared, skipped }
}
