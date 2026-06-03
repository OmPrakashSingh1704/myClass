import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { MarksGrid, type GridStudent, type GridSubject } from './marks-grid'

export default async function ExamDetail({ params }: { params: Promise<{ batchId: string; examId: string }> }) {
  await requireProfile()
  const { batchId, examId } = await params
  const supabase = await createClient()
  const { data: exam } = await supabase.from('exams').select('id, name, batch_id').eq('id', examId).maybeSingle()
  if (!exam) notFound()

  const { data: subjects } = await supabase.from('exam_subjects')
    .select('id, name, max_marks, pass_marks, position').eq('exam_id', examId).order('position')
  const { data: enr } = await supabase.from('enrollments').select('student:students(id, name, roll_no)').eq('batch_id', exam.batch_id)
  const students: GridStudent[] = (enr ?? []).map((e: any) => e.student).filter(Boolean)
  const { data: marks } = await supabase.from('marks').select('exam_subject_id, student_id, obtained_marks').eq('exam_id', examId)
  const initial: Record<string, number> = {}
  for (const m of marks ?? []) initial[`${(m as any).student_id}:${(m as any).exam_subject_id}`] = Number((m as any).obtained_marks)

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{exam.name}</h1>
        <p className="text-sm text-muted-foreground">Enter and save marks for each student.</p>
      </div>
      <MarksGrid examId={examId} subjects={(subjects ?? []) as GridSubject[]} students={students} initial={initial} />
    </section>
  )
}
