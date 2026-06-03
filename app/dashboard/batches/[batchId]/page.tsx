import { notFound } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { Roster, type RosterStudent } from './roster'

export default async function BatchDetailPage({ params }: { params: Promise<{ batchId: string }> }) {
  await requireProfile()
  const { batchId } = await params
  const supabase = await createClient()

  const { data: batch } = await supabase
    .from('batches').select('id, name, subject, schedule').eq('id', batchId).maybeSingle()
  if (!batch) notFound()

  const { data: enrollments } = await supabase
    .from('enrollments')
    .select('student:students(id, name, roll_no, parent_name, father_phone, mother_phone)')
    .eq('batch_id', batchId)
  const students: RosterStudent[] = (enrollments ?? [])
    .map((e: any) => e.student)
    .filter(Boolean)

  return (
    <section>
      <h1>{batch.name}</h1>
      <p style={{ color: '#666' }}>{batch.subject}{batch.schedule ? ` · ${batch.schedule}` : ''}</p>
      <p style={{ display: 'flex', gap: 12 }}>
        <a href={`/dashboard/batches/${batch.id}/attendance`}>Take attendance →</a>
        <a href={`/dashboard/batches/${batch.id}/consolidated`}>Consolidated →</a>
        <a href={`/dashboard/batches/${batch.id}/fees`}>Fees →</a>
        <a href={`/dashboard/batches/${batch.id}/exams`}>Exams →</a>
      </p>
      <Roster batchId={batch.id} batchName={batch.name} initialStudents={students} />
    </section>
  )
}
