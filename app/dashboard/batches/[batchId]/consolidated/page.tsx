import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { ConsolidatedView } from './view'
import type { Sess, Rec, Stu } from '@/lib/attendance/summary'

export default async function ConsolidatedPage({ params }: { params: Promise<{ batchId: string }> }) {
  await requireProfile()
  const { batchId } = await params
  const supabase = await createClient()

  const { data: batch } = await supabase.from('batches').select('id, name').eq('id', batchId).maybeSingle()
  if (!batch) notFound()

  const { data: enrollments } = await supabase
    .from('enrollments').select('student:students(id, name, roll_no)').eq('batch_id', batchId)
  const students: Stu[] = (enrollments ?? []).map((e: any) => e.student).filter(Boolean)

  const { data: sessionRows } = await supabase
    .from('attendance_sessions').select('id, date').eq('batch_id', batchId)
  const sessions: Sess[] = (sessionRows ?? []) as Sess[]

  const sessionIds = sessions.map((s) => s.id)
  let records: Rec[] = []
  if (sessionIds.length) {
    const { data: recs } = await supabase
      .from('attendance_records').select('session_id, student_id, status').in('session_id', sessionIds)
    records = (recs ?? []) as Rec[]
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Consolidated — {batch.name}</h1>
        <p className="text-sm text-muted-foreground">Attendance summary across all sessions for this batch.</p>
      </div>
      <ConsolidatedView sessions={sessions} records={records} students={students} batchName={batch.name} />
    </section>
  )
}
