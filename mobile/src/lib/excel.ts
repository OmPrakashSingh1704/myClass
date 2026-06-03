import * as XLSX from 'xlsx'
import type { StudentInput } from '@/repositories/students'
import { saveFile, XLSX_MIME } from '@/lib/save-file'

const HEADERS = ['Name', 'Roll', 'Parent', 'Father phone', 'Mother phone']

function workbookBase64(wb: XLSX.WorkBook): string {
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }) as string
}

export async function downloadTemplate(): Promise<void> {
  const ws = XLSX.utils.aoa_to_sheet([HEADERS])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Students')
  await saveFile('students-template.xlsx', workbookBase64(wb), XLSX_MIME)
}

type ExportRow = Pick<StudentInput, 'name' | 'roll_no' | 'parent_name' | 'father_phone' | 'mother_phone'>

export async function exportRoster(students: ExportRow[], filename: string): Promise<void> {
  const aoa = [
    HEADERS,
    ...students.map((s) => [s.name, s.roll_no ?? '', s.parent_name ?? '', s.father_phone ?? '', s.mother_phone ?? '']),
  ]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Roster')
  await saveFile(filename, workbookBase64(wb), XLSX_MIME)
}

export async function parseStudentFile(file: File): Promise<StudentInput[]> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })

  const pick = (r: Record<string, unknown>, wanted: string[]): string => {
    for (const k of Object.keys(r)) {
      if (wanted.includes(k.trim().toLowerCase())) return String(r[k] ?? '').trim()
    }
    return ''
  }

  return rows
    .map((r) => ({
      name: pick(r, ['name', 'student name', 'student']),
      roll_no: pick(r, ['roll', 'roll no', 'roll_no', 'rollno']) || null,
      parent_name: pick(r, ['parent', 'parent name', 'parent_name']) || null,
      father_phone: pick(r, ['father phone', 'father_phone', 'father']) || null,
      mother_phone: pick(r, ['mother phone', 'mother_phone', 'mother']) || null,
      photo_path: null,
    }))
    .filter((r) => r.name !== '')
}
