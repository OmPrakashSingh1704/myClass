import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { Dues, type DueRow } from './dues'

export default async function BatchFeesPage({ params }: { params: Promise<{ batchId: string }> }) {
  await requireProfile()
  const { batchId } = await params
  const supabase = await createClient()

  const { data: batch } = await supabase.from('batches').select('id, name').eq('id', batchId).maybeSingle()
  if (!batch) notFound()

  const { data: enrollments } = await supabase
    .from('enrollments').select('student:students(id, name, roll_no)').eq('batch_id', batchId)
  const students = (enrollments ?? []).map((e: any) => e.student).filter(Boolean)
  const studentIds = students.map((s: any) => s.id)

  let rows: DueRow[] = []
  if (studentIds.length) {
    const { data: bals } = await supabase
      .from('fee_invoice_balances')
      .select('invoice_id, student_id, title, amount, due_date, paid, balance, status, overdue')
      .in('student_id', studentIds)
    const nameById = new Map(students.map((s: any) => [s.id, s.name]))
    rows = (bals ?? []).map((b: any) => ({ ...b, student_name: nameById.get(b.student_id) ?? '' }))
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fees — {batch.name}</h1>
        <p className="text-sm text-muted-foreground">View dues and record payments for students in this batch.</p>
      </div>
      <Dues rows={rows} />
    </section>
  )
}
