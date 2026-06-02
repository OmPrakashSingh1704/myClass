'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { downloadTemplate, parseStudentFile, exportRoster } from '@/lib/students/excel'
import type { StudentRow } from '@/lib/students/import'

export type RosterStudent = {
  id: string
  name: string
  roll_no: string | null
  parent_name: string | null
  father_phone: string | null
  mother_phone: string | null
}

type FormState = { name: string; roll_no: string; parent_name: string; father_phone: string; mother_phone: string }
const EMPTY_FORM: FormState = { name: '', roll_no: '', parent_name: '', father_phone: '', mother_phone: '' }
const orNull = (s: string) => (s.trim() === '' ? null : s.trim())

export function Roster(
  { batchId, batchName, initialStudents }:
  { batchId: string; batchName: string; initialStudents: RosterStudent[] },
) {
  const router = useRouter()
  const supabase = createClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))
  const startEdit = (s: RosterStudent) => {
    setEditingId(s.id)
    setForm({
      name: s.name, roll_no: s.roll_no ?? '', parent_name: s.parent_name ?? '',
      father_phone: s.father_phone ?? '', mother_phone: s.mother_phone ?? '',
    })
  }
  const cancelEdit = () => { setEditingId(null); setForm(EMPTY_FORM) }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setMsg(null)
    if (editingId) {
      const { error } = await supabase.from('students').update({
        name: form.name, roll_no: orNull(form.roll_no), parent_name: orNull(form.parent_name),
        father_phone: orNull(form.father_phone), mother_phone: orNull(form.mother_phone),
      }).eq('id', editingId)
      if (error) { setError(error.message); return }
      cancelEdit(); router.refresh()
    } else {
      const row: StudentRow = {
        name: form.name, roll_no: orNull(form.roll_no), parent_name: orNull(form.parent_name),
        father_phone: orNull(form.father_phone), mother_phone: orNull(form.mother_phone),
      }
      const { error } = await supabase.rpc('import_students', { p_batch_id: batchId, p_rows: [row] })
      if (error) { setError(error.message); return }
      setForm(EMPTY_FORM); router.refresh()
    }
  }

  async function removeStudent(studentId: string) {
    setError(null)
    const { error } = await supabase.from('enrollments').delete()
      .eq('batch_id', batchId).eq('student_id', studentId)
    if (error) { setError(error.message); return }
    router.refresh()
  }

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null); setMsg(null)
    try {
      const rows = await parseStudentFile(file)
      const { data, error } = await supabase.rpc('import_students', { p_batch_id: batchId, p_rows: rows })
      if (error) { setError(error.message); return }
      const r = data as { created: number; updated: number; enrolled: number; skipped: unknown[] }
      setMsg(`Imported: ${r.created} created, ${r.updated} updated, ${r.enrolled} newly enrolled, ${r.skipped.length} skipped.`)
      router.refresh()
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, margin: '1rem 0', flexWrap: 'wrap' }}>
        <button onClick={() => downloadTemplate()}>Download template</button>
        <button onClick={() => fileRef.current?.click()}>Import Excel</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={onImport} />
        <button onClick={() => exportRoster(initialStudents, `${batchName}-roster.xlsx`)}>Export Excel</button>
      </div>

      <form onSubmit={submit} style={{ display: 'flex', gap: 8, margin: '1rem 0', flexWrap: 'wrap' }}>
        <input required placeholder="Student name" value={form.name} onChange={set('name')} />
        <input placeholder="Roll no" value={form.roll_no} onChange={set('roll_no')} />
        <input placeholder="Parent name" value={form.parent_name} onChange={set('parent_name')} />
        <input placeholder="Father phone" value={form.father_phone} onChange={set('father_phone')} />
        <input placeholder="Mother phone" value={form.mother_phone} onChange={set('mother_phone')} />
        <button type="submit">{editingId ? 'Save' : 'Add student'}</button>
        {editingId && <button type="button" onClick={cancelEdit}>Cancel</button>}
      </form>

      {msg && <p style={{ color: 'green' }}>{msg}</p>}
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}

      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr><th align="left">Name</th><th align="left">Roll</th><th align="left">Father</th><th align="left">Mother</th><th /></tr>
        </thead>
        <tbody>
          {initialStudents.map((s) => (
            <tr key={s.id} style={{ borderTop: '1px solid #eee' }}>
              <td>{s.name}</td><td>{s.roll_no}</td><td>{s.father_phone}</td><td>{s.mother_phone}</td>
              <td align="right">
                <button onClick={() => startEdit(s)}>Edit</button>{' '}
                <button onClick={() => removeStudent(s.id)}>Remove</button>
              </td>
            </tr>
          ))}
          {initialStudents.length === 0 && (
            <tr><td colSpan={5} style={{ padding: '0.5rem 0', color: '#666' }}>No students yet.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
