import type { Db } from '@/db/types'
import { newId } from '@/db/id'

export type Student = {
  id: string
  name: string
  roll_no: string | null
  parent_name: string | null
  father_phone: string | null
  mother_phone: string | null
  photo_path: string | null
}

export type StudentInput = Omit<Student, 'id'>

const norm = (s: string | null | undefined): string | null => {
  const t = (s ?? '').trim()
  return t === '' ? null : t
}

export async function listStudentsInBatch(db: Db, batchId: string): Promise<Student[]> {
  return db.query<Student>(
    `select s.id, s.name, s.roll_no, s.parent_name, s.father_phone, s.mother_phone, s.photo_path
     from students s
     join enrollments e on e.student_id = s.id
     where e.batch_id = ?
     order by (s.roll_no is null), s.roll_no, s.name`,
    [batchId],
  )
}

async function enroll(db: Db, studentId: string, batchId: string): Promise<void> {
  await db.run('insert or ignore into enrollments (id, student_id, batch_id) values (?, ?, ?)', [
    newId(),
    studentId,
    batchId,
  ])
}

export async function addStudent(db: Db, batchId: string, input: StudentInput): Promise<string> {
  const id = newId()
  await db.run(
    `insert into students (id, name, roll_no, parent_name, father_phone, mother_phone, photo_path)
     values (?, ?, ?, ?, ?, ?, ?)`,
    [id, input.name.trim(), norm(input.roll_no), norm(input.parent_name), norm(input.father_phone), norm(input.mother_phone), input.photo_path ?? null],
  )
  await enroll(db, id, batchId)
  return id
}

export async function updateStudent(db: Db, id: string, input: StudentInput): Promise<void> {
  await db.run(
    `update students set name = ?, roll_no = ?, parent_name = ?, father_phone = ?, mother_phone = ?, photo_path = ?
     where id = ?`,
    [input.name.trim(), norm(input.roll_no), norm(input.parent_name), norm(input.father_phone), norm(input.mother_phone), input.photo_path ?? null, id],
  )
}

export async function setStudentPhoto(db: Db, id: string, photoPath: string | null): Promise<void> {
  await db.run('update students set photo_path = ? where id = ?', [photoPath, id])
}

/** Remove a student from a batch (deletes the enrolment; the student record stays). */
export async function removeFromBatch(db: Db, studentId: string, batchId: string): Promise<void> {
  await db.run('delete from enrollments where student_id = ? and batch_id = ?', [studentId, batchId])
}

export type ImportResult = { created: number; updated: number; enrolled: number; skipped: number }

/** Import rows into a batch: upsert students by roll_no, enrol each. Mirrors the online import
 *  (coalesce so blank import fields don't wipe existing data). */
export async function importStudents(db: Db, batchId: string, rows: StudentInput[]): Promise<ImportResult> {
  const res: ImportResult = { created: 0, updated: 0, enrolled: 0, skipped: 0 }
  for (const r of rows) {
    const name = (r.name ?? '').trim()
    if (!name) { res.skipped++; continue }
    const roll = norm(r.roll_no)

    let studentId: string | null = null
    if (roll) {
      const existing = await db.query<{ id: string }>('select id from students where roll_no = ?', [roll])
      studentId = existing[0]?.id ?? null
    }

    if (studentId) {
      await db.run(
        `update students set name = ?,
           parent_name = coalesce(?, parent_name),
           father_phone = coalesce(?, father_phone),
           mother_phone = coalesce(?, mother_phone)
         where id = ?`,
        [name, norm(r.parent_name), norm(r.father_phone), norm(r.mother_phone), studentId],
      )
      res.updated++
    } else {
      studentId = newId()
      await db.run(
        `insert into students (id, name, roll_no, parent_name, father_phone, mother_phone)
         values (?, ?, ?, ?, ?, ?)`,
        [studentId, name, roll, norm(r.parent_name), norm(r.father_phone), norm(r.mother_phone)],
      )
      res.created++
    }

    const before = await db.query<{ c: number }>(
      'select count(*) as c from enrollments where student_id = ? and batch_id = ?',
      [studentId, batchId],
    )
    await enroll(db, studentId, batchId)
    if ((before[0]?.c ?? 0) === 0) res.enrolled++
  }
  return res
}
