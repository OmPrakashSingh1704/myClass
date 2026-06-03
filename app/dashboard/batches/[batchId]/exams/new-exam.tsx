'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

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
    <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '1rem 0' }}>
      <select required value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
        <option value="">Template…</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <input required placeholder="Exam name" value={name} onChange={(e) => setName(e.target.value)} />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <button type="submit">Create exam</button>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
