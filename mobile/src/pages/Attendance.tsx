import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useDb } from '@/db/provider'
import { getBatch, type Batch } from '@/repositories/batches'
import { listStudentsInBatch, type Student } from '@/repositories/students'
import { getAttendance, saveAttendance, type MarkMap } from '@/repositories/attendance'
import type { Status } from '@/lib/attendance'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { CallButtons } from '@/components/call-buttons'
import { cn } from '@/lib/utils'

const today = () => new Date().toISOString().slice(0, 10)

const STATUSES: { value: Status; label: string; cls: string }[] = [
  { value: 'present', label: 'P', cls: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/40' },
  { value: 'absent', label: 'A', cls: 'bg-red-500/15 text-red-600 border-red-500/40' },
  { value: 'late', label: 'L', cls: 'bg-amber-500/15 text-amber-600 border-amber-500/40' },
]

export function Attendance() {
  const db = useDb()
  const { id = '' } = useParams()
  const [batch, setBatch] = useState<Batch | null>(null)
  const [students, setStudents] = useState<Student[]>([])
  const [date, setDate] = useState(today())
  const [marks, setMarks] = useState<MarkMap>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (async () => {
      setBatch(await getBatch(db, id))
      setStudents(await listStudentsInBatch(db, id))
    })()
  }, [db, id])

  useEffect(() => {
    setMsg(null)
    void getAttendance(db, id, date).then(setMarks)
  }, [db, id, date])

  const setStatus = (sid: string, status: Status) =>
    setMarks((m) => ({ ...m, [sid]: m[sid] === status ? null : status }))

  async function save() {
    setBusy(true)
    setMsg(null)
    const r = await saveAttendance(db, id, date, marks)
    setBusy(false)
    setMsg(`Saved ${r.marked}, cleared ${r.cleared}.`)
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Attendance — {batch?.name ?? ''}</h1>
        <p className="text-sm text-muted-foreground">Mark present / absent / late per day.</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex max-w-xs flex-col gap-1.5">
            <Label htmlFor="att-date">Date</Label>
            <Input id="att-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <div className="space-y-2">
        {students.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card px-3 py-2">
            <div className="min-w-0">
              <div className="font-medium">{s.name}</div>
              {s.roll_no && <div className="text-xs text-muted-foreground">Roll {s.roll_no}</div>}
            </div>
            <div className="flex items-center gap-2">
              <CallButtons father={s.father_phone} mother={s.mother_phone} />
              <div className="flex gap-1.5">
                {STATUSES.map((st) => (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => setStatus(s.id, st.value)}
                    className={cn(
                      'size-9 rounded-md border text-sm font-semibold transition-colors',
                      marks[s.id] === st.value ? st.cls : 'border-border text-muted-foreground hover:bg-muted',
                    )}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
        {students.length === 0 && (
          <p className="text-sm text-muted-foreground">No students enrolled — add them in the roster.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={save} disabled={busy || students.length === 0}>{busy ? 'Saving…' : 'Save attendance'}</Button>
        {msg && <span className="text-sm text-emerald-600">{msg}</span>}
        <Button asChild variant="outline" size="sm"><Link to={`/batches/${id}/consolidated`}>Consolidated →</Link></Button>
      </div>
    </section>
  )
}
