import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useDb } from '@/db/provider'
import { getExam, listExamSubjects, getMarks, saveMarks, type Exam, type ExamSubject } from '@/repositories/exams'
import { listStudentsInBatch, type Student } from '@/repositories/students'
import { downloadMarksheet } from '@/lib/marksheet-pdf'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'

const key = (studentId: string, subjectId: string) => `${studentId}:${subjectId}`

export function ExamDetail() {
  const db = useDb()
  const { examId = '' } = useParams()
  const [exam, setExam] = useState<Exam | null>(null)
  const [subjects, setSubjects] = useState<ExamSubject[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [cells, setCells] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (async () => {
      const ex = await getExam(db, examId)
      setExam(ex)
      setSubjects(await listExamSubjects(db, examId))
      setStudents(ex ? await listStudentsInBatch(db, ex.batch_id) : [])
      const marks = await getMarks(db, examId)
      const init: Record<string, string> = {}
      for (const m of marks) init[key(m.student_id, m.exam_subject_id)] = String(m.obtained_marks)
      setCells(init)
    })()
  }, [db, examId])

  async function save() {
    setBusy(true)
    setMsg(null)
    const rows = students.flatMap((st) =>
      subjects.map((su) => {
        const v = cells[key(st.id, su.id)]
        return { studentId: st.id, examSubjectId: su.id, obtained: v === undefined || v === '' ? null : Number(v) }
      }),
    )
    const r = await saveMarks(db, examId, rows)
    setBusy(false)
    setMsg(`Saved ${r.saved}, cleared ${r.cleared}, skipped ${r.skipped}.`)
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{exam?.name ?? 'Exam'}</h1>
        <p className="text-sm text-muted-foreground">Enter marks; download per-student marksheets.</p>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Student</TableHead>
            {subjects.map((s) => (
              <TableHead key={s.id}>{s.name} <span className="text-muted-foreground">/{s.max_marks}</span></TableHead>
            ))}
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {students.map((st) => (
            <TableRow key={st.id}>
              <TableCell>{st.name}</TableCell>
              {subjects.map((su) => (
                <TableCell key={su.id}>
                  <Input
                    type="number"
                    min="0"
                    max={su.max_marks}
                    className="w-20"
                    value={cells[key(st.id, su.id)] ?? ''}
                    onChange={(e) => setCells((c) => ({ ...c, [key(st.id, su.id)]: e.target.value }))}
                  />
                </TableCell>
              ))}
              <TableCell className="text-right">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadMarksheet(db, examId, { id: st.id, name: st.name, roll_no: st.roll_no, photo_path: st.photo_path })}
                >
                  Marksheet
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {students.length === 0 && (
            <TableRow>
              <TableCell colSpan={subjects.length + 2} className="text-center text-muted-foreground">No students enrolled.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={busy || students.length === 0}>{busy ? 'Saving…' : 'Save marks'}</Button>
        {msg && <span className="text-sm text-emerald-600">{msg}</span>}
      </div>
    </section>
  )
}
