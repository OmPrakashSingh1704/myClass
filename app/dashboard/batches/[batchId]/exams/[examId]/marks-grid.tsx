'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { DownloadMarksheet } from '@/app/dashboard/download-marksheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'

export type GridSubject = { id: string; name: string; max_marks: number; pass_marks: number; position: number }
export type GridStudent = { id: string; name: string; roll_no: string | null }

export function MarksGrid(
  { examId, subjects, students, initial }:
  { examId: string; subjects: GridSubject[]; students: GridStudent[]; initial: Record<string, number> },
) {
  const router = useRouter(); const supabase = createClient()
  const [cells, setCells] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, String(v)])),
  )
  const [msg, setMsg] = useState<string | null>(null); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const key = (st: string, su: string) => `${st}:${su}`

  async function save() {
    setBusy(true); setError(null); setMsg(null)
    const rows = students.flatMap((st) => subjects.map((su) => {
      const v = cells[key(st.id, su.id)]
      return { student_id: st.id, exam_subject_id: su.id, obtained_marks: v === undefined || v === '' ? null : Number(v) }
    }))
    const { data, error } = await supabase.rpc('save_marks', { p_exam_id: examId, p_rows: rows })
    setBusy(false)
    if (error) { setError(error.message); return }
    const r = data as { saved: number; cleared: number; skipped: unknown[] }
    setMsg(`Saved ${r.saved}, cleared ${r.cleared}, skipped ${r.skipped.length}.`); router.refresh()
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Student</TableHead>
              {subjects.map((s) => (
                <TableHead key={s.id} className="text-center">
                  {s.name}<br /><span className="text-xs text-muted-foreground">/{s.max_marks}</span>
                </TableHead>
              ))}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.map((st) => (
              <TableRow key={st.id}>
                <TableCell className="font-medium whitespace-nowrap">{st.name}</TableCell>
                {subjects.map((su) => (
                  <TableCell key={su.id} className="text-center">
                    <Input
                      type="number"
                      min="0"
                      max={su.max_marks}
                      className="w-16 text-center"
                      value={cells[key(st.id, su.id)] ?? ''}
                      onChange={(e) => setCells((c) => ({ ...c, [key(st.id, su.id)]: e.target.value }))}
                    />
                  </TableCell>
                ))}
                <TableCell className="text-right">
                  <DownloadMarksheet examId={examId} studentId={st.id} />
                </TableCell>
              </TableRow>
            ))}
            {students.length === 0 && (
              <TableRow>
                <TableCell colSpan={subjects.length + 2} className="text-muted-foreground">No students enrolled.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-col gap-2">
        <div>
          <Button onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save marks'}
          </Button>
        </div>
        {msg && <p className="text-sm text-emerald-600">{msg}</p>}
        {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </div>
    </div>
  )
}
