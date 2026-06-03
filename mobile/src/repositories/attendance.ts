import type { Db } from '@/db/types'
import { newId } from '@/db/id'
import type { Status, Sess, Rec } from '@/lib/attendance'

/** student_id -> status; null means unmarked (clear the record). */
export type MarkMap = Record<string, Status | null>

async function getOrCreateSession(db: Db, batchId: string, date: string): Promise<string> {
  const rows = await db.query<{ id: string }>(
    'select id from attendance_sessions where batch_id = ? and date = ?',
    [batchId, date],
  )
  if (rows[0]) return rows[0].id
  const id = newId()
  await db.run('insert into attendance_sessions (id, batch_id, date) values (?, ?, ?)', [id, batchId, date])
  return id
}

/** Marks for a (batch, date) as student_id -> status (only marked students present). */
export async function getAttendance(db: Db, batchId: string, date: string): Promise<MarkMap> {
  const rows = await db.query<{ student_id: string; status: Status }>(
    `select r.student_id, r.status from attendance_records r
     join attendance_sessions s on s.id = r.session_id
     where s.batch_id = ? and s.date = ?`,
    [batchId, date],
  )
  const map: MarkMap = {}
  for (const r of rows) map[r.student_id] = r.status
  return map
}

/** Reconcile a (batch, date) session to match `marks`. null/absent-from-map → cleared.
 *  Only students currently enrolled in the batch are persisted. */
export async function saveAttendance(
  db: Db, batchId: string, date: string, marks: MarkMap,
): Promise<{ marked: number; cleared: number }> {
  const sid = await getOrCreateSession(db, batchId, date)
  const enrolledRows = await db.query<{ student_id: string }>(
    'select student_id from enrollments where batch_id = ?',
    [batchId],
  )
  const enrolled = new Set(enrolledRows.map((e) => e.student_id))

  let marked = 0
  let cleared = 0
  for (const [studentId, status] of Object.entries(marks)) {
    if (!enrolled.has(studentId)) continue
    const existing = await db.query<{ id: string }>(
      'select id from attendance_records where session_id = ? and student_id = ?',
      [sid, studentId],
    )
    if (status == null) {
      if (existing[0]) {
        await db.run('delete from attendance_records where id = ?', [existing[0].id])
        cleared++
      }
    } else if (existing[0]) {
      await db.run('update attendance_records set status = ? where id = ?', [status, existing[0].id])
      marked++
    } else {
      await db.run(
        'insert into attendance_records (id, session_id, student_id, status) values (?, ?, ?, ?)',
        [newId(), sid, studentId, status],
      )
      marked++
    }
  }
  return { marked, cleared }
}

export async function listSessions(db: Db, batchId: string): Promise<Sess[]> {
  return db.query<Sess>('select id, date from attendance_sessions where batch_id = ? order by date', [batchId])
}

export async function listRecords(db: Db, batchId: string): Promise<Rec[]> {
  return db.query<Rec>(
    `select r.session_id, r.student_id, r.status from attendance_records r
     join attendance_sessions s on s.id = r.session_id
     where s.batch_id = ?`,
    [batchId],
  )
}
