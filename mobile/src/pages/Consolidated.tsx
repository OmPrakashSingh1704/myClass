import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useDb } from '@/db/provider'
import { getBatch, type Batch } from '@/repositories/batches'
import { listStudentsInBatch } from '@/repositories/students'
import { listSessions, listRecords } from '@/repositories/attendance'
import { getSettings, type Settings } from '@/repositories/settings'
import { buildConsolidated, exportRegister, type ConsolidatedRow, type Sess, type Rec, type Stu } from '@/lib/attendance'
import { WhatsAppButtons } from '@/components/whatsapp-buttons'
import { NotifyAll } from '@/components/notify-all'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'

type Phones = { father: string | null; mother: string | null }

export function Consolidated() {
  const db = useDb()
  const { id = '' } = useParams()
  const [batch, setBatch] = useState<Batch | null>(null)
  const [rows, setRows] = useState<ConsolidatedRow[]>([])
  const [sessions, setSessions] = useState<Sess[]>([])
  const [records, setRecords] = useState<Rec[]>([])
  const [roster, setRoster] = useState<Stu[]>([])
  const [phoneById, setPhoneById] = useState<Record<string, Phones>>({})
  const [settings, setSettings] = useState<Settings | null>(null)

  useEffect(() => {
    void (async () => {
      setBatch(await getBatch(db, id))
      const students = await listStudentsInBatch(db, id)
      const stu: Stu[] = students.map((s) => ({ id: s.id, name: s.name, roll_no: s.roll_no }))
      const phones: Record<string, Phones> = {}
      for (const s of students) phones[s.id] = { father: s.father_phone, mother: s.mother_phone }
      const ss = await listSessions(db, id)
      const rr = await listRecords(db, id)
      setRoster(stu)
      setPhoneById(phones)
      setSettings(await getSettings(db))
      setSessions(ss)
      setRecords(rr)
      setRows(buildConsolidated(ss, rr, stu))
    })()
  }, [db, id])

  const attMsg = (r: ConsolidatedRow) =>
    `${settings?.institute_name || 'MyClass'}\nAttendance for ${r.name}\nPresent ${r.present}, Absent ${r.absent}, Late ${r.late} (${r.pctPresent === null ? '—' : `${r.pctPresent}%`} present).`

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Consolidated — {batch?.name ?? ''}</h1>
        <p className="text-sm text-muted-foreground">
          {sessions.length} session{sessions.length === 1 ? '' : 's'} recorded.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => exportRegister(sessions, records, roster, `${batch?.name ?? 'register'}.xlsx`)}
        >
          Export register (Excel)
        </Button>
        <NotifyAll
          countryCode={settings?.country_code ?? '91'}
          recipients={rows.map((r) => ({
            id: r.id, name: r.name,
            father: phoneById[r.id]?.father ?? null,
            mother: phoneById[r.id]?.mother ?? null,
            message: attMsg(r),
          }))}
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Student</TableHead>
            <TableHead>Present</TableHead>
            <TableHead>Absent</TableHead>
            <TableHead>Late</TableHead>
            <TableHead>% Present</TableHead>
            <TableHead>Notify</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>{r.name}</TableCell>
              <TableCell><Badge className="bg-emerald-500 text-white hover:bg-emerald-600">{r.present}</Badge></TableCell>
              <TableCell><Badge className="bg-red-500 text-white hover:bg-red-600">{r.absent}</Badge></TableCell>
              <TableCell><Badge className="bg-amber-500 text-white hover:bg-amber-600">{r.late}</Badge></TableCell>
              <TableCell className="font-medium">{r.pctPresent === null ? '—' : `${r.pctPresent}%`}</TableCell>
              <TableCell>
                <WhatsAppButtons
                  father={phoneById[r.id]?.father ?? null}
                  mother={phoneById[r.id]?.mother ?? null}
                  countryCode={settings?.country_code ?? '91'}
                  message={attMsg(r)}
                />
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-muted-foreground">No students.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  )
}
