import { useEffect, useState, type FormEvent } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useDb } from '@/db/provider'
import { getBatch, type Batch } from '@/repositories/batches'
import { listTemplates, listExams, createExam, type Template, type Exam } from '@/repositories/exams'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'

const SELECT_CLS =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]'

export function Exams() {
  const db = useDb()
  const navigate = useNavigate()
  const { id = '' } = useParams()
  const [batch, setBatch] = useState<Batch | null>(null)
  const [templates, setTemplates] = useState<Template[]>([])
  const [exams, setExams] = useState<Exam[]>([])
  const [templateId, setTemplateId] = useState('')
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    setBatch(await getBatch(db, id))
    setTemplates(await listTemplates(db))
    setExams(await listExams(db, id))
  }
  useEffect(() => { void reload() }, [db, id])

  async function create(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!templateId || !name.trim()) { setError('Pick a template and enter an exam name.'); return }
    const examId = await createExam(db, { templateId, batchId: id, name, examDate: date || null })
    navigate(`/batches/${id}/exams/${examId}`)
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Exams — {batch?.name ?? ''}</h1>
        <p className="text-sm text-muted-foreground">Create an exam from a template, then enter marks.</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={create} className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="e-tpl">Template</Label>
              <select id="e-tpl" className={SELECT_CLS} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">Template…</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="e-name">Exam name</Label>
              <Input id="e-name" placeholder="e.g. Unit Test 1" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="e-date">Date</Label>
              <Input id="e-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <Button type="submit">Create exam</Button>
          </form>
        </CardContent>
      </Card>

      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <div className="space-y-2">
        {exams.map((e) => (
          <Link key={e.id} to={`/batches/${id}/exams/${e.id}`} className="block">
            <Card className="p-4 transition-colors hover:border-primary/40 hover:bg-muted/40">
              <span className="font-medium">{e.name}</span>
              {e.exam_date && <span className="text-sm text-muted-foreground"> · {e.exam_date}</span>}
            </Card>
          </Link>
        ))}
        {exams.length === 0 && <p className="text-sm text-muted-foreground">No exams yet.</p>}
      </div>
    </section>
  )
}
