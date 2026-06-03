import { useEffect, useRef, useState, type FormEvent, type ChangeEvent, type ReactNode } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useDb } from '@/db/provider'
import { getBatch, type Batch } from '@/repositories/batches'
import {
  listStudentsInBatch, addStudent, updateStudent, removeFromBatch, setStudentPhoto,
  importStudents, type Student, type StudentInput,
} from '@/repositories/students'
import { savePhoto, deletePhoto } from '@/lib/photos'
import { downloadReport } from '@/lib/report-pdf'
import { downloadTemplate, parseStudentFile, exportRoster } from '@/lib/excel'
import { StudentAvatar } from '@/components/student-avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'

type Form = { name: string; roll_no: string; parent_name: string; father_phone: string; mother_phone: string }
const EMPTY: Form = { name: '', roll_no: '', parent_name: '', father_phone: '', mother_phone: '' }
const toInput = (f: Form, photo_path: string | null): StudentInput => ({
  name: f.name,
  roll_no: f.roll_no || null,
  parent_name: f.parent_name || null,
  father_phone: f.father_phone || null,
  mother_phone: f.mother_phone || null,
  photo_path,
})

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  )
}

export function BatchDetail() {
  const db = useDb()
  const { id = '' } = useParams()
  const [batch, setBatch] = useState<Batch | null>(null)
  const [students, setStudents] = useState<Student[]>([])
  const [form, setForm] = useState<Form>(EMPTY)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const photoTargetRef = useRef<string | null>(null)
  const excelInputRef = useRef<HTMLInputElement>(null)

  async function reload() {
    setBatch(await getBatch(db, id))
    setStudents(await listStudentsInBatch(db, id))
  }
  useEffect(() => {
    void reload()
  }, [db, id])

  const set = (k: keyof Form) => (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const setPhone = (k: 'father_phone' | 'mother_phone') => (e: ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value.replace(/[^\d+\-() ]/g, '') }))

  function startEdit(s: Student) {
    setEditingId(s.id)
    setForm({
      name: s.name, roll_no: s.roll_no ?? '', parent_name: s.parent_name ?? '',
      father_phone: s.father_phone ?? '', mother_phone: s.mother_phone ?? '',
    })
  }
  function cancelEdit() {
    setEditingId(null)
    setForm(EMPTY)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null); setMsg(null)
    if (!form.name.trim()) return
    try {
      if (editingId) {
        const existing = students.find((s) => s.id === editingId)
        await updateStudent(db, editingId, toInput(form, existing?.photo_path ?? null))
        cancelEdit()
      } else {
        await addStudent(db, id, toInput(form, null))
        setForm(EMPTY)
      }
      await reload()
    } catch (err) {
      setError(String((err as Error)?.message ?? err))
    }
  }

  async function remove(studentId: string) {
    setError(null)
    await removeFromBatch(db, studentId, id)
    await reload()
  }

  function pickPhoto(studentId: string) {
    photoTargetRef.current = studentId
    photoInputRef.current?.click()
  }
  async function onPhotoSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const studentId = photoTargetRef.current
    if (photoInputRef.current) photoInputRef.current.value = ''
    if (!file || !studentId) return
    setError(null); setMsg(null)
    try {
      const newPath = await savePhoto(studentId, file)
      await setStudentPhoto(db, studentId, newPath)
      setMsg('Photo updated.')
      await reload()
    } catch (err) {
      setError(String((err as Error)?.message ?? err))
    }
  }
  async function removePhoto(studentId: string, path: string | null) {
    setError(null); setMsg(null)
    if (path) await deletePhoto(path)
    await setStudentPhoto(db, studentId, null)
    await reload()
  }

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (excelInputRef.current) excelInputRef.current.value = ''
    if (!file) return
    setError(null); setMsg(null)
    try {
      const rows = await parseStudentFile(file)
      const r = await importStudents(db, id, rows)
      setMsg(`Imported: ${r.created} created, ${r.updated} updated, ${r.enrolled} newly enrolled, ${r.skipped} skipped.`)
      await reload()
    } catch (err) {
      setError(String((err as Error)?.message ?? err))
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{batch?.name ?? 'Batch'}</h1>
        <p className="text-sm text-muted-foreground">{batch?.subject ?? 'Roster & students'}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link to={`/batches/${id}/attendance`}>Attendance →</Link></Button>
        <Button asChild variant="outline" size="sm"><Link to={`/batches/${id}/consolidated`}>Consolidated →</Link></Button>
        <Button asChild variant="outline" size="sm"><Link to={`/batches/${id}/fees`}>Fees →</Link></Button>
        <Button asChild variant="outline" size="sm"><Link to={`/batches/${id}/exams`}>Exams →</Link></Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => downloadTemplate()}>Download template</Button>
        <Button variant="outline" size="sm" onClick={() => excelInputRef.current?.click()}>Import Excel</Button>
        <input ref={excelInputRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={onImport} />
        <Button variant="outline" size="sm" onClick={() => exportRoster(students, `${batch?.name ?? 'roster'}.xlsx`)}>Export Excel</Button>
      </div>
      <input ref={photoInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onPhotoSelected} />

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
            <Field label="Student name"><Input placeholder="Student name" value={form.name} onChange={set('name')} required /></Field>
            <Field label="Roll no"><Input placeholder="Roll no" value={form.roll_no} onChange={set('roll_no')} /></Field>
            <Field label="Parent name"><Input placeholder="Parent name" value={form.parent_name} onChange={set('parent_name')} /></Field>
            <Field label="Father phone"><Input type="tel" inputMode="tel" placeholder="Father phone" value={form.father_phone} onChange={setPhone('father_phone')} /></Field>
            <Field label="Mother phone"><Input type="tel" inputMode="tel" placeholder="Mother phone" value={form.mother_phone} onChange={setPhone('mother_phone')} /></Field>
            <Button type="submit">{editingId ? 'Save' : 'Add student'}</Button>
            {editingId && <Button type="button" variant="outline" onClick={cancelEdit}>Cancel</Button>}
          </form>
        </CardContent>
      </Card>

      {msg && <p className="text-sm text-emerald-600">{msg}</p>}
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Photo</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Roll</TableHead>
            <TableHead>Parent</TableHead>
            <TableHead>Father phone</TableHead>
            <TableHead>Mother phone</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {students.map((s) => (
            <TableRow key={s.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <StudentAvatar path={s.photo_path} name={s.name} />
                  <Button type="button" variant="ghost" size="sm" onClick={() => pickPhoto(s.id)}>
                    {s.photo_path ? 'Change' : 'Upload'}
                  </Button>
                  {s.photo_path && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => removePhoto(s.id, s.photo_path)}>Remove</Button>
                  )}
                </div>
              </TableCell>
              <TableCell>{s.name}</TableCell>
              <TableCell>{s.roll_no}</TableCell>
              <TableCell>{s.parent_name}</TableCell>
              <TableCell>
                {s.father_phone ? <a className="text-primary underline-offset-4 hover:underline" href={`tel:${s.father_phone}`}>{s.father_phone}</a> : null}
              </TableCell>
              <TableCell>
                {s.mother_phone ? <a className="text-primary underline-offset-4 hover:underline" href={`tel:${s.mother_phone}`}>{s.mother_phone}</a> : null}
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => downloadReport(db, { id: s.id, name: s.name, roll_no: s.roll_no, photo_path: s.photo_path })}>Report</Button>
                  <Button variant="outline" size="sm" onClick={() => startEdit(s)}>Edit</Button>
                  <Button variant="destructive" size="sm" onClick={() => remove(s.id)}>Remove</Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {students.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="text-center text-muted-foreground">No students yet.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  )
}
