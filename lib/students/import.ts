export type StudentRow = {
  name: string
  roll_no: string | null
  parent_name: string | null
  father_phone: string | null
  mother_phone: string | null
}

export const TEMPLATE_HEADERS = ['name', 'roll_no', 'parent_name', 'father_phone', 'mother_phone'] as const

const HEADER_ALIASES: Record<string, keyof StudentRow> = {
  name: 'name', 'student name': 'name', 'student': 'name',
  roll_no: 'roll_no', roll: 'roll_no', 'roll no': 'roll_no', 'roll number': 'roll_no',
  parent_name: 'parent_name', parent: 'parent_name', "parent name": 'parent_name',
  father_phone: 'father_phone', father: 'father_phone', "father phone": 'father_phone',
  mother_phone: 'mother_phone', mother: 'mother_phone', "mother phone": 'mother_phone',
}

const clean = (v: unknown): string | null => {
  const s = v == null ? '' : String(v).trim()
  return s === '' ? null : s
}

/** Map raw sheet row objects (arbitrary header casing/spacing) to StudentRow shape. Pure. */
export function mapSheetRows(raw: Record<string, unknown>[]): StudentRow[] {
  return raw.map((r) => {
    const out: StudentRow = {
      name: '', roll_no: null, parent_name: null, father_phone: null, mother_phone: null,
    }
    for (const [key, val] of Object.entries(r)) {
      const field = HEADER_ALIASES[key.trim().toLowerCase()]
      if (!field) continue
      const c = clean(val)
      if (field === 'name') out.name = c ?? ''
      else out[field] = c
    }
    return out
  })
}
