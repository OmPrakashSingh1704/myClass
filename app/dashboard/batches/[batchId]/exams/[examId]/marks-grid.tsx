'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { DownloadMarksheet } from '@/app/dashboard/download-marksheet'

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
    <div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th align="left">Student</th>{subjects.map((s) => <th key={s.id}>{s.name}<br /><small>/{s.max_marks}</small></th>)}<th /></tr></thead>
        <tbody>
          {students.map((st) => (
            <tr key={st.id} style={{ borderTop: '1px solid #eee' }}>
              <td>{st.name}</td>
              {subjects.map((su) => (
                <td key={su.id} align="center">
                  <input type="number" min="0" max={su.max_marks} style={{ width: 60 }}
                    value={cells[key(st.id, su.id)] ?? ''}
                    onChange={(e) => setCells((c) => ({ ...c, [key(st.id, su.id)]: e.target.value }))} />
                </td>
              ))}
              <td align="right"><DownloadMarksheet examId={examId} studentId={st.id} /></td>
            </tr>
          ))}
          {students.length === 0 && <tr><td colSpan={subjects.length + 2} style={{ color: '#666' }}>No students enrolled.</td></tr>}
        </tbody>
      </table>
      <p><button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save marks'}</button></p>
      {msg && <p style={{ color: 'green' }}>{msg}</p>}
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
    </div>
  )
}
