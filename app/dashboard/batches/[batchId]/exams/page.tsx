import Link from 'next/link'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { NewExam } from './new-exam'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'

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
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Exams — {batch.name}</h1>
        <p className="text-sm text-muted-foreground">Manage exams for this batch.</p>
      </div>
      {canManage && <NewExam batchId={batchId} templates={templates ?? []} />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Exam</TableHead>
            <TableHead>Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(exams ?? []).map((e) => (
            <TableRow key={e.id}>
              <TableCell>
                <Button asChild variant="link" className="p-0 h-auto">
                  <Link href={`/dashboard/batches/${batchId}/exams/${e.id}`}>{e.name}</Link>
                </Button>
              </TableCell>
              <TableCell className="text-muted-foreground">{e.exam_date ?? '—'}</TableCell>
            </TableRow>
          ))}
          {(exams ?? []).length === 0 && (
            <TableRow>
              <TableCell colSpan={2} className="text-muted-foreground">No exams yet.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  )
}
