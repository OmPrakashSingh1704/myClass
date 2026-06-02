'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export type MarkerStudent = {
  id: string; name: string; roll_no: string | null; father_phone: string | null; mother_phone: string | null
}
type Status = 'present' | 'absent' | 'late'

export function AttendanceMarker(
  { batchId, date, students, initial }:
  { batchId: string; date: string; students: MarkerStudent[]; initial: Record<string, Status> },
) {
  const router = useRouter()
  const supabase = createClient()
  const [marks, setMarks] = useState<Record<string, Status | undefined>>(initial)
  const [day, setDay] = useState(date)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const setStatus = (id: string, s: Status | undefined) => setMarks((m) => ({ ...m, [id]: s }))

  async function save() {
    setBusy(true); setError(null); setMsg(null)
    const rows = students.map((s) => ({ student_id: s.id, status: marks[s.id] ?? null }))
    const { data, error } = await supabase.rpc('save_attendance', {
      p_batch_id: batchId, p_date: day, p_records: rows,
    })
    setBusy(false)
    if (error) { setError(error.message); return }
    const r = data as { saved: number; cleared: number; skipped: unknown[] }
    setMsg(`Saved ${r.saved}, cleared ${r.cleared}, skipped ${r.skipped.length}.`)
    router.refresh()
  }

  return (
    <div>
      <p>
        <label>Date: <input type="date" value={day}
          onChange={(e) => { setDay(e.target.value); router.push(`?date=${e.target.value}`) }} /></label>
      </p>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th align="left">Roll</th><th align="left">Name</th><th>Status</th><th>Call</th></tr></thead>
        <tbody>
          {students.map((s) => {
            const cur = marks[s.id] ?? ''
            return (
              <tr key={s.id} style={{ borderTop: '1px solid #eee' }}>
                <td>{s.roll_no}</td><td>{s.name}</td>
                <td align="center">
                  {(['present', 'absent', 'late'] as Status[]).map((st) => (
                    <button key={st} type="button"
                      onClick={() => setStatus(s.id, cur === st ? undefined : st)}
                      style={{ fontWeight: cur === st ? 'bold' : 'normal', margin: '0 2px',
                               background: cur === st ? '#1f2937' : '#eee', color: cur === st ? '#fff' : '#000' }}>
                      {st[0].toUpperCase()}
                    </button>
                  ))}
                </td>
                <td align="center">
                  {s.father_phone && <a href={`tel:${s.father_phone}`}>📞F</a>}{' '}
                  {s.mother_phone && <a href={`tel:${s.mother_phone}`}>📞M</a>}
                </td>
              </tr>
            )
          })}
          {students.length === 0 && <tr><td colSpan={4} style={{ color: '#666' }}>No students enrolled.</td></tr>}
        </tbody>
      </table>
      <p><button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save attendance'}</button></p>
      {msg && <p style={{ color: 'green' }}>{msg}</p>}
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
    </div>
  )
}
