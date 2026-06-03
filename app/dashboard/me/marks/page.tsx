import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveMyStudents } from '@/lib/portal/my-students'
import { StudentSwitcher } from '../student-switcher'
import { buildMarksheet, type SubjectDef, type MarkRow } from '@/lib/exams/marksheet'
import { DownloadMarksheet } from '@/app/dashboard/download-marksheet'

export default async function MyMarksPage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  await requireProfile()
  const { studentId } = await searchParams
  const mine = await resolveMyStudents()
  if (mine.length === 0) return <section><h1>Marks</h1><p>No student linked to your account.</p></section>
  const current = mine.find((s) => s.id === studentId) ?? mine[0]

  const supabase = await createClient()
  // exams visible to this student (RLS: is_my_exam). Then per exam, subjects + this student's marks.
  const { data: marks } = await supabase.from('marks')
    .select('exam_id, exam_subject_id, obtained_marks').eq('student_id', current.id)
  const examIds = [...new Set((marks ?? []).map((m: any) => m.exam_id))]
  let exams: { id: string; name: string }[] = []
  let subjectsByExam: Record<string, SubjectDef[]> = {}
  if (examIds.length) {
    const { data: ex } = await supabase.from('exams').select('id, name').in('id', examIds)
    exams = (ex ?? []) as any
    const { data: subs } = await supabase.from('exam_subjects')
      .select('id, exam_id, name, max_marks, pass_marks, position').in('exam_id', examIds)
    for (const s of subs ?? []) (subjectsByExam[(s as any).exam_id] ??= []).push(s as any)
  }

  return (
    <section>
      <h1>Marks — {current.name}</h1>
      <StudentSwitcher students={mine} current={current.id} />
      {exams.length === 0 && <p>No results yet.</p>}
      {exams.map((e) => {
        const ms = buildMarksheet(subjectsByExam[e.id] ?? [],
          (marks ?? []).filter((m: any) => m.exam_id === e.id).map((m: any) => ({ exam_subject_id: m.exam_subject_id, obtained_marks: Number(m.obtained_marks) })) as MarkRow[])
        return (
          <div key={e.id} style={{ borderTop: '1px solid #eee', padding: '0.5rem 0' }}>
            <strong>{e.name}</strong> — {ms.totalObtained}/{ms.totalMax} · {ms.pct === null ? '—' : `${ms.pct}%`} · Grade {ms.grade} · {ms.result}{' '}
            <DownloadMarksheet examId={e.id} studentId={current.id} />
          </div>
        )
      })}
    </section>
  )
}
