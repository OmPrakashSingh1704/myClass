import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveMyStudents, signedPhotoUrl } from '@/lib/portal/my-students'
import { StudentSwitcher } from '../student-switcher'
import { PortalHeader } from '../portal-header'
import { buildConsolidated, type Sess, type Rec, type Stu } from '@/lib/attendance/summary'
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'

export default async function MyAttendancePage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  await requireProfile()
  const { studentId } = await searchParams
  const mine = await resolveMyStudents()
  if (mine.length === 0) return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Attendance</h1>
      </div>
      <p className="text-sm text-muted-foreground">No student linked to your account.</p>
    </section>
  )
  const current = mine.find((s) => s.id === studentId) ?? mine[0]
  const photoUrl = await signedPhotoUrl(current.photo_path)

  const supabase = await createClient()
  const { data: recs } = await supabase
    .from('attendance_records').select('session_id, student_id, status').eq('student_id', current.id)
  const sessionIds = [...new Set((recs ?? []).map((r: any) => r.session_id))]
  let sessions: Sess[] = []
  if (sessionIds.length) {
    const { data: ss } = await supabase.from('attendance_sessions').select('id, date').in('id', sessionIds)
    sessions = (ss ?? []) as Sess[]
  }
  const rows = buildConsolidated(sessions, (recs ?? []) as Rec[], [{ id: current.id, name: current.name }] as Stu[])
  const r = rows[0]

  return (
    <section className="space-y-6">
      <PortalHeader title={`Attendance — ${current.name}`} subtitle="Summary of attendance records." name={current.name} photoUrl={photoUrl} />
      <StudentSwitcher students={mine} current={current.id} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Present</TableHead>
            <TableHead>Absent</TableHead>
            <TableHead>Late</TableHead>
            <TableHead>% Present</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>
              <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white">{r.present}</Badge>
            </TableCell>
            <TableCell>
              <Badge className="bg-red-500 hover:bg-red-600 text-white">{r.absent}</Badge>
            </TableCell>
            <TableCell>
              <Badge className="bg-amber-500 hover:bg-amber-600 text-white">{r.late}</Badge>
            </TableCell>
            <TableCell className="font-medium">
              {r.pctPresent === null ? '—' : `${r.pctPresent}%`}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>
  )
}
