import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveMyStudents } from '@/lib/portal/my-students'
import { StudentSwitcher } from '../student-switcher'
import { buildConsolidated, type Sess, type Rec, type Stu } from '@/lib/attendance/summary'

export default async function MyAttendancePage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  await requireProfile()
  const { studentId } = await searchParams
  const mine = await resolveMyStudents()
  if (mine.length === 0) return <section><h1>Attendance</h1><p>No student linked to your account.</p></section>
  const current = mine.find((s) => s.id === studentId) ?? mine[0]

  const supabase = await createClient()
  const { data: recs } = await supabase
    .from('attendance_records').select('session_id, student_id, status').eq('student_id', current.id)
  const sessionIds = [...new Set((recs ?? []).map((r: any) => r.session_id))]
  let sessions: Sess[] = []
  if (sessionIds.length) {
    const { data: ss } = await supabase.from('attendance_sessions').select('id, date').in('id', sessionIds)
    sessions = (ss ?? []) as Sess[]
  }
  const rows = buildConsolidated(sessions, (recs ?? []) as Rec[], [{ id: current.id, name: current.name }] as Stu[])
  const r = rows[0]

  return (
    <section>
      <h1>Attendance — {current.name}</h1>
      <StudentSwitcher students={mine} current={current.id} />
      <p>Present: {r.present} · Absent: {r.absent} · Late: {r.late} · % Present: {r.pctPresent === null ? '—' : `${r.pctPresent}%`}</p>
    </section>
  )
}
