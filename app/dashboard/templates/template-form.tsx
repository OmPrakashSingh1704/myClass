'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'

type Subj = { name: string; max: string; pass: string }

export function TemplateForm() {
  const router = useRouter()
  const supabase = createClient()
  const [name, setName] = useState('')
  const [subs, setSubs] = useState<Subj[]>([{ name: '', max: '100', pass: '33' }])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { data: tpl, error: te } = await supabase.from('marksheet_templates').insert({ name }).select('id').single()
    if (te) { setError(te.message); setBusy(false); return }
    const rows = subs.filter((s) => s.name.trim()).map((s, i) => ({
      template_id: tpl.id, name: s.name.trim(), max_marks: Number(s.max), pass_marks: Number(s.pass), position: i,
    }))
    if (rows.length) {
      const { error: se } = await supabase.from('template_subjects').insert(rows)
      if (se) { setError(se.message); setBusy(false); return }
    }
    setName(''); setSubs([{ name: '', max: '100', pass: '33' }]); setBusy(false); router.refresh()
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-name">Template name</Label>
            <Input
              id="tpl-name"
              required
              placeholder="Template name (e.g. Term Exam)"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            {subs.map((s, i) => (
              <div key={i} className="flex flex-wrap gap-2">
                <Input
                  placeholder="Subject"
                  value={s.name}
                  onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, name: e.target.value } : v))}
                />
                <Input
                  type="number"
                  placeholder="Max"
                  value={s.max}
                  onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, max: e.target.value } : v))}
                  className="w-20"
                />
                <Input
                  type="number"
                  placeholder="Pass"
                  value={s.pass}
                  onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, pass: e.target.value } : v))}
                  className="w-20"
                />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setSubs((x) => [...x, { name: '', max: '100', pass: '33' }])}>
              + subject
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Create template'}
            </Button>
          </div>
          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  )
}
