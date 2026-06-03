'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { downloadTemplate, parseStudentFile, exportRoster } from '@/lib/students/excel'
import type { StudentRow } from '@/lib/students/import'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'

export type RosterStudent = {
  id: string
  name: string
  roll_no: string | null
  parent_name: string | null
  father_phone: string | null
  mother_phone: string | null
  photo_path: string | null
  photo_url: string | null
}

type FormState = { name: string; roll_no: string; parent_name: string; father_phone: string; mother_phone: string }
const EMPTY_FORM: FormState = { name: '', roll_no: '', parent_name: '', father_phone: '', mother_phone: '' }
const orNull = (s: string) => (s.trim() === '' ? null : s.trim())

/** Downscale an image to a max edge and re-encode as JPEG so uploads stay small. Browser-only. */
async function downscaleImage(file: File, maxEdge = 600, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas context')
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', quality),
  )
}

export function Roster(
  { batchId, batchName, initialStudents, instituteId }:
  { batchId: string; batchName: string; initialStudents: RosterStudent[]; instituteId: string },
) {
  const router = useRouter()
  const supabase = createClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const photoTargetRef = useRef<string | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))
  // Phone fields accept only digits and common separators (+ - ( ) space) — strip letters as typed.
  const setPhone = (k: 'father_phone' | 'mother_phone') => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value.replace(/[^\d+\-() ]/g, '') }))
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

  function pickPhoto(studentId: string) {
    photoTargetRef.current = studentId
    photoInputRef.current?.click()
  }

  async function onPhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const studentId = photoTargetRef.current
    if (photoInputRef.current) photoInputRef.current.value = ''
    if (!file || !studentId) return
    setError(null); setMsg(null)
    let upload: Blob = file
    let ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
    let contentType = file.type || 'application/octet-stream'
    try {
      upload = await downscaleImage(file)
      ext = 'jpg'
      contentType = 'image/jpeg'
    } catch {
      // Couldn't decode/resize (e.g. HEIC) — upload the original; the bucket size limit still applies.
    }
    const path = `${instituteId}/${studentId}.${ext}`
    const { error: upErr } = await supabase.storage
      .from('student-photos').upload(path, upload, { upsert: true, contentType })
    if (upErr) { setError(upErr.message); return }
    const { error: dbErr } = await supabase.from('students').update({ photo_path: path }).eq('id', studentId)
    if (dbErr) { setError(dbErr.message); return }
    setMsg('Photo updated.')
    router.refresh()
  }

  async function removePhoto(studentId: string, photoPath: string | null) {
    setError(null); setMsg(null)
    if (photoPath) await supabase.storage.from('student-photos').remove([photoPath])
    const { error } = await supabase.from('students').update({ photo_path: null }).eq('id', studentId)
    if (error) { setError(error.message); return }
    setMsg('Photo removed.')
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => downloadTemplate()}>Download template</Button>
        <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>Import Excel</Button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={onImport} />
        <Button variant="outline" size="sm" onClick={() => exportRoster(initialStudents, `${batchName}-roster.xlsx`)}>Export Excel</Button>
      </div>

      {/* Add / Edit form */}
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="roster-name">Student name</Label>
              <Input
                id="roster-name"
                required
                placeholder="Student name"
                value={form.name}
                onChange={set('name')}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="roster-roll">Roll no</Label>
              <Input
                id="roster-roll"
                placeholder="Roll no"
                value={form.roll_no}
                onChange={set('roll_no')}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="roster-parent">Parent name</Label>
              <Input
                id="roster-parent"
                placeholder="Parent name"
                value={form.parent_name}
                onChange={set('parent_name')}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="roster-father">Father phone</Label>
              <Input
                id="roster-father"
                type="tel"
                inputMode="tel"
                placeholder="Father phone"
                value={form.father_phone}
                onChange={setPhone('father_phone')}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="roster-mother">Mother phone</Label>
              <Input
                id="roster-mother"
                type="tel"
                inputMode="tel"
                placeholder="Mother phone"
                value={form.mother_phone}
                onChange={setPhone('mother_phone')}
              />
            </div>
            <Button type="submit">{editingId ? 'Save' : 'Add student'}</Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={cancelEdit}>Cancel</Button>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Feedback messages */}
      {msg && <p className="text-sm text-emerald-600">{msg}</p>}
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      {/* hidden input used by the per-row photo upload */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={onPhotoSelected}
      />

      {/* Roster table — columns: Photo, Name, Roll, Parent, Father phone, Mother phone, actions */}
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
          {initialStudents.map((s) => (
            <TableRow key={s.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  {s.photo_url ? (
                    <img src={s.photo_url} alt={s.name} className="size-10 rounded-full object-cover" />
                  ) : (
                    <div className="flex size-10 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground">
                      {s.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <Button type="button" variant="ghost" size="sm" onClick={() => pickPhoto(s.id)}>
                    {s.photo_url ? 'Change' : 'Upload'}
                  </Button>
                  {s.photo_url && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => removePhoto(s.id, s.photo_path)}>
                      Remove
                    </Button>
                  )}
                </div>
              </TableCell>
              <TableCell>{s.name}</TableCell>
              <TableCell>{s.roll_no}</TableCell>
              <TableCell>{s.parent_name}</TableCell>
              <TableCell>{s.father_phone}</TableCell>
              <TableCell>{s.mother_phone}</TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => startEdit(s)}>Edit</Button>
                  <Button variant="destructive" size="sm" onClick={() => removeStudent(s.id)}>Remove</Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {initialStudents.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="text-center text-muted-foreground">No students yet.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
