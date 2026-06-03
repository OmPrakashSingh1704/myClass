export type SubjectDef = { id: string; name: string; max_marks: number; pass_marks: number; position: number }
export type MarkRow = { exam_subject_id: string; obtained_marks: number }

export function gradeFor(pct: number | null): string {
  if (pct === null) return '—'
  if (pct >= 90) return 'A'
  if (pct >= 75) return 'B'
  if (pct >= 60) return 'C'
  if (pct >= 40) return 'D'
  return 'F'
}

export type MarksheetRow = { id: string; name: string; max: number; pass_marks: number; obtained: number | null; passed: boolean }
export type Marksheet = {
  rows: MarksheetRow[]
  totalObtained: number; totalMax: number; pct: number | null; grade: string; result: string
}

/** Build a marksheet from snapshotted exam subjects + a student's marks. Pure.
 *  Mirrors the marksheet Edge Function. Unmarked subjects count as 0 toward totals, not passed. */
export function buildMarksheet(subjects: SubjectDef[], marks: MarkRow[]): Marksheet {
  const byId = new Map(marks.map((m) => [m.exam_subject_id, Number(m.obtained_marks)]))
  const rows: MarksheetRow[] = [...subjects].sort((a, b) => a.position - b.position).map((s) => {
    const obtained = byId.has(s.id) ? byId.get(s.id)! : null
    return { id: s.id, name: s.name, max: Number(s.max_marks), pass_marks: Number(s.pass_marks),
             obtained, passed: obtained !== null && obtained >= Number(s.pass_marks) }
  })
  const totalMax = rows.reduce((n, r) => n + r.max, 0)
  const totalObtained = rows.reduce((n, r) => n + (r.obtained ?? 0), 0)
  const pct = totalMax === 0 ? null : Math.round((totalObtained / totalMax) * 100)
  return { rows, totalObtained, totalMax, pct, grade: gradeFor(pct), result: pct === null ? '—' : pct >= 40 ? 'Pass' : 'Fail' }
}
