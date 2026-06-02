'use client'
import { buildConsolidated, type Sess, type Rec, type Stu } from '@/lib/attendance/summary'
import { exportRegister } from '@/lib/attendance/excel'

export function ConsolidatedView(
  { sessions, records, students, batchName }:
  { sessions: Sess[]; records: Rec[]; students: Stu[]; batchName: string },
) {
  const rows = buildConsolidated(sessions, records, students)
  return (
    <div>
      <p>
        <button onClick={() => exportRegister(sessions, records, students, `${batchName}-register.xlsx`)}>
          Export register (Excel)
        </button>{' '}
        <span style={{ color: '#666' }}>{sessions.length} session(s)</span>
      </p>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th align="left">Name</th><th>Present</th><th>Absent</th><th>Late</th><th>% Present</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} style={{ borderTop: '1px solid #eee' }}>
              <td>{r.name}</td><td align="center">{r.present}</td><td align="center">{r.absent}</td>
              <td align="center">{r.late}</td><td align="center">{r.pctPresent === null ? '—' : `${r.pctPresent}%`}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={5} style={{ color: '#666' }}>No students.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
