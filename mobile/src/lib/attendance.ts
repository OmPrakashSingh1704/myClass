import * as XLSX from 'xlsx'
import { saveFile, XLSX_MIME } from '@/lib/save-file'

export type Status = 'present' | 'absent' | 'late'
export type Stu = { id: string; name: string; roll_no?: string | null }
export type Sess = { id: string; date: string }
export type Rec = { session_id: string; student_id: string; status: Status }

const CODE: Record<Status, 'P' | 'A' | 'L'> = { present: 'P', absent: 'A', late: 'L' }

export type ConsolidatedRow = {
  id: string; name: string; present: number; absent: number; late: number; marked: number; pctPresent: number | null
}

/** Per-student P/A/L counts and % present (denominator = marked sessions). Pure. */
export function buildConsolidated(_sessions: Sess[], records: Rec[], students: Stu[]): ConsolidatedRow[] {
  return students.map((s) => {
    const mine = records.filter((r) => r.student_id === s.id)
    const present = mine.filter((r) => r.status === 'present').length
    const absent = mine.filter((r) => r.status === 'absent').length
    const late = mine.filter((r) => r.status === 'late').length
    const marked = present + absent + late
    return {
      id: s.id, name: s.name, present, absent, late, marked,
      pctPresent: marked === 0 ? null : Math.round((present / marked) * 100),
    }
  })
}

export type RegisterMatrix = {
  dates: string[]
  rows: Array<{ student: Stu; cells: ('P' | 'A' | 'L' | '')[]; present: number; absent: number; late: number }>
}

/** Wide register: dates ascending as columns, P/A/L/blank cells per student. Pure. */
export function buildRegisterMatrix(sessions: Sess[], records: Rec[], students: Stu[]): RegisterMatrix {
  const ordered = [...sessions].sort((a, b) => a.date.localeCompare(b.date))
  const dates = ordered.map((s) => s.date)
  const byKey = new Map<string, Status>()
  for (const r of records) byKey.set(`${r.session_id}:${r.student_id}`, r.status)

  const rows = students.map((student) => {
    let present = 0, absent = 0, late = 0
    const cells = ordered.map((sess) => {
      const st = byKey.get(`${sess.id}:${student.id}`)
      if (!st) return ''
      if (st === 'present') present++
      else if (st === 'absent') absent++
      else late++
      return CODE[st]
    })
    return { student, cells, present, absent, late }
  })
  return { dates, rows }
}

/** Build a wide register .xlsx and trigger a download. Header: roll_no, name, <dates…>, P, A, L. */
export async function exportRegister(sessions: Sess[], records: Rec[], students: Stu[], filename = 'attendance-register.xlsx'): Promise<void> {
  const { dates, rows } = buildRegisterMatrix(sessions, records, students)
  const header = ['roll_no', 'name', ...dates, 'P', 'A', 'L']
  const aoa: (string | number)[][] = [header]
  for (const row of rows) {
    aoa.push([row.student.roll_no ?? '', row.student.name, ...row.cells, row.present, row.absent, row.late])
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Register')
  await saveFile(filename, XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }) as string, XLSX_MIME)
}
