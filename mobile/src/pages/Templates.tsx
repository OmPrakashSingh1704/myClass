import { useEffect, useState, type FormEvent } from 'react'
import { useDb } from '@/db/provider'
import {
  listTemplates, getTemplateSubjects, createTemplate, deleteTemplate,
  type Template, type TemplateSubject,
} from '@/repositories/exams'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'

type SubRow = { name: string; max: string; pass: string }
type WithSubs = { tpl: Template; subs: TemplateSubject[] }

export function Templates() {
  const db = useDb()
  const [items, setItems] = useState<WithSubs[]>([])
  const [name, setName] = useState('')
  const [subs, setSubs] = useState<SubRow[]>([{ name: '', max: '100', pass: '33' }])
  const [busy, setBusy] = useState(false)

  async function reload() {
    const tpls = await listTemplates(db)
    setItems(await Promise.all(tpls.map(async (tpl) => ({ tpl, subs: await getTemplateSubjects(db, tpl.id) }))))
  }
  useEffect(() => { void reload() }, [db])

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    await createTemplate(
      db, name,
      subs.filter((s) => s.name.trim()).map((s) => ({ name: s.name, max_marks: Number(s.max), pass_marks: Number(s.pass) })),
    )
    setName('')
    setSubs([{ name: '', max: '100', pass: '33' }])
    setBusy(false)
    await reload()
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Marksheet templates</h1>
        <p className="text-sm text-muted-foreground">Reusable subject sets. Create exams from these in a batch.</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={create} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="t-name">Template name</Label>
              <Input id="t-name" placeholder="e.g. Term Exam" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            {subs.map((s, i) => (
              <div key={i} className="flex flex-wrap gap-2">
                <Input placeholder="Subject" value={s.name} onChange={(e) => setSubs((x) => x.map((v, j) => (j === i ? { ...v, name: e.target.value } : v)))} />
                <Input type="number" placeholder="Max" className="w-24" value={s.max} onChange={(e) => setSubs((x) => x.map((v, j) => (j === i ? { ...v, max: e.target.value } : v)))} />
                <Input type="number" placeholder="Pass" className="w-24" value={s.pass} onChange={(e) => setSubs((x) => x.map((v, j) => (j === i ? { ...v, pass: e.target.value } : v)))} />
              </div>
            ))}
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setSubs((x) => [...x, { name: '', max: '100', pass: '33' }])}>+ subject</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create template'}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-2">
        {items.map(({ tpl, subs: ss }) => (
          <Card key={tpl.id}>
            <CardContent className="flex items-center justify-between gap-4 pt-6">
              <div className="min-w-0">
                <div className="font-medium">{tpl.name}</div>
                <div className="text-sm text-muted-foreground">
                  {ss.map((s) => `${s.name} (${s.max_marks}/${s.pass_marks})`).join(', ') || 'no subjects'}
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={async () => { await deleteTemplate(db, tpl.id); await reload() }}>Delete</Button>
            </CardContent>
          </Card>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">No templates yet.</p>}
      </div>
    </section>
  )
}
