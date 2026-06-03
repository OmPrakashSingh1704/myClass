import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useDb } from '@/db/provider'
import { listBatches, createBatch, type Batch } from '@/repositories/batches'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'

export function Batches() {
  const db = useDb()
  const [batches, setBatches] = useState<Batch[]>([])
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [busy, setBusy] = useState(false)

  const reload = () => void listBatches(db).then(setBatches)
  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db])

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    await createBatch(db, { name, subject })
    setName('')
    setSubject('')
    setBusy(false)
    reload()
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Batches &amp; students</h1>
        <p className="text-sm text-muted-foreground">Create batches and manage their rosters.</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={add} className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="b-name">Batch name</Label>
              <Input id="b-name" placeholder="e.g. Grade 5" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="b-subject">Subject (optional)</Label>
              <Input id="b-subject" placeholder="e.g. Maths" value={subject} onChange={(e) => setSubject(e.target.value)} />
            </div>
            <Button type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add batch'}</Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-2">
        {batches.map((b) => (
          <Link key={b.id} to={`/batches/${b.id}`} className="group block">
            <Card className="flex-row items-center gap-4 p-4 transition-colors hover:border-primary/40 hover:bg-muted/40">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{b.name}</div>
                {b.subject && <div className="text-sm text-muted-foreground">{b.subject}</div>}
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Card>
          </Link>
        ))}
        {batches.length === 0 && <p className="text-sm text-muted-foreground">No batches yet.</p>}
      </div>
    </section>
  )
}
