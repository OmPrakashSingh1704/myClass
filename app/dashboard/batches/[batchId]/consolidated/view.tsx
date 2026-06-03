'use client'
import { buildConsolidated, type Sess, type Rec, type Stu } from '@/lib/attendance/summary'
import { exportRegister } from '@/lib/attendance/excel'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export function ConsolidatedView(
  { sessions, records, students, batchName }:
  { sessions: Sess[]; records: Rec[]; students: Stu[]; batchName: string },
) {
  const rows = buildConsolidated(sessions, records, students)
  return (
    <Card>
      <CardContent className="pt-6 space-y-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportRegister(sessions, records, students, `${batchName}-register.xlsx`)}
          >
            Export register (Excel)
          </Button>
          <span className="text-sm text-muted-foreground">{sessions.length} session(s)</span>
        </div>

        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="text-center">Present</TableHead>
                <TableHead className="text-center">Absent</TableHead>
                <TableHead className="text-center">Late</TableHead>
                <TableHead className="text-center">% Present</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const pct = r.pctPresent
                const pctLabel = pct === null ? '—' : `${pct}%`
                const pctClass =
                  pct === null
                    ? 'text-muted-foreground'
                    : pct >= 75
                    ? 'text-emerald-600 font-medium'
                    : pct >= 50
                    ? 'text-amber-600 font-medium'
                    : 'text-red-600 font-medium'
                return (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/10">
                        {r.present}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="bg-red-500/10 text-red-700 hover:bg-red-500/10">
                        {r.absent}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="bg-amber-500/10 text-amber-700 hover:bg-amber-500/10">
                        {r.late}
                      </Badge>
                    </TableCell>
                    <TableCell className={`text-center ${pctClass}`}>
                      {pctLabel}
                    </TableCell>
                  </TableRow>
                )
              })}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                    No students.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}
