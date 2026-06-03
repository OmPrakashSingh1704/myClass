'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export type MarkerStudent = {
  id: string; name: string; roll_no: string | null; father_phone: string | null; mother_phone: string | null
}
type Status = 'present' | 'absent' | 'late'

const STATUS_STYLES: Record<Status, { base: string; selected: string; label: string }> = {
  present: {
    base: 'bg-emerald-500/10 text-emerald-600 border border-transparent hover:border-emerald-300',
    selected: 'bg-emerald-500/20 text-emerald-700 border border-emerald-500 font-semibold',
    label: 'P',
  },
  absent: {
    base: 'bg-red-500/10 text-red-600 border border-transparent hover:border-red-300',
    selected: 'bg-red-500/20 text-red-700 border border-red-500 font-semibold',
    label: 'A',
  },
  late: {
    base: 'bg-amber-500/10 text-amber-600 border border-transparent hover:border-amber-300',
    selected: 'bg-amber-500/20 text-amber-700 border border-amber-500 font-semibold',
    label: 'L',
  },
}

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
    <Card>
      <CardContent className="pt-6 space-y-6">
        <div className="flex items-center gap-3">
          <Label htmlFor="attendance-date">Date:</Label>
          <Input
            id="attendance-date"
            type="date"
            value={day}
            className="w-44"
            onChange={(e) => { setDay(e.target.value); router.push(`?date=${e.target.value}`) }}
          />
        </div>

        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Roll</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead className="text-center">Call</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {students.map((s) => {
                const cur = marks[s.id] ?? ''
                return (
                  <TableRow key={s.id}>
                    <TableCell className="text-muted-foreground">{s.roll_no}</TableCell>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell className="text-center">
                      <div className="inline-flex gap-1.5">
                        {(['present', 'absent', 'late'] as Status[]).map((st) => {
                          const styles = STATUS_STYLES[st]
                          const isSelected = cur === st
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStatus(s.id, cur === st ? undefined : st)}
                              title={st}
                              className={[
                                'inline-flex h-7 w-7 items-center justify-center rounded-md text-xs transition-colors',
                                isSelected ? styles.selected : styles.base,
                              ].join(' ')}
                            >
                              {styles.label}
                            </button>
                          )
                        })}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="inline-flex gap-1">
                        {s.father_phone && (
                          <Button asChild variant="link" size="sm">
                            <a href={`tel:${s.father_phone}`}>📞F</a>
                          </Button>
                        )}{' '}
                        {s.mother_phone && (
                          <Button asChild variant="link" size="sm">
                            <a href={`tel:${s.mother_phone}`}>📞M</a>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
              {students.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                    No students enrolled.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col gap-3">
          <div>
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Save attendance'}
            </Button>
          </div>
          {msg && <p className="text-sm text-emerald-600">{msg}</p>}
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        </div>
      </CardContent>
    </Card>
  )
}
