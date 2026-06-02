import * as XLSX from 'xlsx'
import { TEMPLATE_HEADERS, mapSheetRows, type StudentRow } from '@/lib/students/import'

/** Trigger a browser download of a blank import template (header row only). */
export function downloadTemplate(filename = 'students-template.xlsx'): void {
  const ws = XLSX.utils.aoa_to_sheet([[...TEMPLATE_HEADERS]])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Students')
  XLSX.writeFile(wb, filename)
}

/** Parse an uploaded .xlsx/.csv File into normalized StudentRow[]. */
export async function parseStudentFile(file: File): Promise<StudentRow[]> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) return []
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
  return mapSheetRows(raw)
}

/** Export a roster to an .xlsx download, using the import column order (round-trippable). */
export function exportRoster(students: StudentRow[], filename = 'roster.xlsx'): void {
  const rows = students.map((s) => ({
    name: s.name, roll_no: s.roll_no ?? '', parent_name: s.parent_name ?? '',
    father_phone: s.father_phone ?? '', mother_phone: s.mother_phone ?? '',
  }))
  const ws = XLSX.utils.json_to_sheet(rows, { header: [...TEMPLATE_HEADERS] })
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Roster')
  XLSX.writeFile(wb, filename)
}
