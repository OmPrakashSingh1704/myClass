import { notFound } from 'next/navigation'
import Link from 'next/link'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { Roster, type RosterStudent } from './roster'
import { Button } from '@/components/ui/button'

export default async function BatchDetailPage({ params }: { params: Promise<{ batchId: string }> }) {
  const profile = await requireProfile()
  const { batchId } = await params
  const supabase = await createClient()

  const { data: batch } = await supabase
    .from('batches').select('id, name, subject, schedule').eq('id', batchId).maybeSingle()
  if (!batch) notFound()

  const { data: enrollments } = await supabase
    .from('enrollments')
    .select('student:students(id, name, roll_no, parent_name, father_phone, mother_phone, photo_path)')
    .eq('batch_id', batchId)
  const rawStudents = (enrollments ?? []).map((e: any) => e.student).filter(Boolean)
  // Photos live in a private bucket; mint short-lived signed URLs for display (RLS-scoped to the caller).
  const students: RosterStudent[] = await Promise.all(
    rawStudents.map(async (s: any) => {
      let photo_url: string | null = null
      if (s.photo_path) {
        const { data } = await supabase.storage.from('student-photos').createSignedUrl(s.photo_path, 3600)
        photo_url = data?.signedUrl ?? null
      }
      return { ...s, photo_url }
    }),
  )

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{batch.name}</h1>
        <p className="text-sm text-muted-foreground">
          {batch.subject}{batch.schedule ? ` · ${batch.schedule}` : ''}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/batches/${batch.id}/attendance`}>Take attendance →</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/batches/${batch.id}/consolidated`}>Consolidated →</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/batches/${batch.id}/fees`}>Fees →</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/batches/${batch.id}/exams`}>Exams →</Link>
        </Button>
      </div>

      <Roster batchId={batch.id} batchName={batch.name} initialStudents={students} instituteId={profile.institute_id} />
    </section>
  )
}
