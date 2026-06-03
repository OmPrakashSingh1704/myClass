'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'

export function NewExam({ batchId, templates }: { batchId: string; templates: { id: string; name: string }[] }) {
  const router = useRouter(); const supabase = createClient()
  const [templateId, setTemplateId] = useState(''); const [name, setName] = useState(''); const [date, setDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null)
    const { error } = await supabase.rpc('create_exam', { p_template_id: templateId, p_batch_id: batchId, p_name: name, p_exam_date: date || null })
    if (error) { setError(error.message); return }
    setName(''); setDate(''); router.refresh()
  }
  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="exam-template">Template</Label>
              <select
                id="exam-template"
                required
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
              >
                <option value="">Template…</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="exam-name">Exam name</Label>
              <Input
                id="exam-name"
                required
                placeholder="Exam name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="exam-date">Date</Label>
              <Input
                id="exam-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <Button type="submit">Create exam</Button>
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
