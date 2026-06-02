import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { AttendanceMarker, type MarkerStudent } from './marker'

export default async function AttendancePage(
  { params, searchParams }:
  { params: Promise<{ batchId: string }>; searchParams: Promise<{ date?: string }> },
) {
  await requireProfile()
  const { batchId } = await params
  const { date: dateParam } = await searchParams
  const date = dateParam ?? new Date().toISOString().slice(0, 10)
  const supabase = await createClient()

  const { data: batch } = await supabase.from('batches').select('id, name').eq('id', batchId).maybeSingle()
  if (!batch) notFound()

  const { data: enrollments } = await supabase
    .from('enrollments')
    .select('student:students(id, name, roll_no, father_phone, mother_phone)')
    .eq('batch_id', batchId)
  const students: MarkerStudent[] = (enrollments ?? []).map((e: any) => e.student).filter(Boolean)

  const { data: session } = await supabase
    .from('attendance_sessions').select('id').eq('batch_id', batchId).eq('date', date).maybeSingle()
  let initial: Record<string, 'present' | 'absent' | 'late'> = {}
  if (session) {
    const { data: recs } = await supabase
      .from('attendance_records').select('student_id, status').eq('session_id', session.id)
    initial = Object.fromEntries((recs ?? []).map((r: any) => [r.student_id, r.status]))
  }

  return (
    <section>
      <h1>Attendance — {batch.name}</h1>
      {/* key={date} remounts the marker when the date changes so its useState(initial)
          picks up the re-fetched statuses (otherwise in-app date switching shows stale marks). */}
      <AttendanceMarker key={date} batchId={batchId} date={date} students={students} initial={initial} />
    </section>
  )
}
