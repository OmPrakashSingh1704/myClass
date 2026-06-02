import * as XLSX from 'xlsx'
import { buildRegisterMatrix, type Sess, type Rec, type Stu } from '@/lib/attendance/summary'

/** Build a wide register .xlsx and trigger a browser download.
 *  Header: roll_no, name, <date columns…>, P, A, L. */
export function exportRegister(
  sessions: Sess[], records: Rec[], students: Stu[], filename = 'attendance-register.xlsx',
): void {
  const { dates, rows } = buildRegisterMatrix(sessions, records, students)
  const header = ['roll_no', 'name', ...dates, 'P', 'A', 'L']
  const aoa: (string | number)[][] = [header]
  for (const row of rows) {
    aoa.push([
      row.student.roll_no ?? '', row.student.name, ...row.cells, row.present, row.absent, row.late,
    ])
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Register')
  XLSX.writeFile(wb, filename)
}
