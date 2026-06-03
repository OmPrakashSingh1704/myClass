import Link from 'next/link'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { NewExam } from './new-exam'

export default async function ExamsPage({ params }: { params: Promise<{ batchId: string }> }) {
  const profile = await requireProfile()
  const { batchId } = await params
  const supabase = await createClient()
  const { data: batch } = await supabase.from('batches').select('id, name').eq('id', batchId).maybeSingle()
  if (!batch) notFound()
  const { data: exams } = await supabase.from('exams').select('id, name, exam_date').eq('batch_id', batchId).order('created_at', { ascending: false })
  const { data: templates } = await supabase.from('marksheet_templates').select('id, name').order('name')
  const canManage = profile.role === 'admin' || profile.role === 'teacher'

  return (
    <section>
      <h1>Exams — {batch.name}</h1>
      {canManage && <NewExam batchId={batchId} templates={templates ?? []} />}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(exams ?? []).map((e) => (
          <li key={e.id} style={{ padding: '0.4rem 0', borderBottom: '1px solid #eee' }}>
            <Link href={`/dashboard/batches/${batchId}/exams/${e.id}`}>{e.name}{e.exam_date ? ` · ${e.exam_date}` : ''}</Link>
          </li>
        ))}
        {(exams ?? []).length === 0 && <li>No exams yet.</li>}
      </ul>
    </section>
  )
}
