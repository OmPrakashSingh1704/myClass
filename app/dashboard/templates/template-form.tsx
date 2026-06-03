'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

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
    <form onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 560, margin: '1rem 0' }}>
      <input required placeholder="Template name (e.g. Term Exam)" value={name} onChange={(e) => setName(e.target.value)} />
      {subs.map((s, i) => (
        <div key={i} style={{ display: 'flex', gap: 6 }}>
          <input placeholder="Subject" value={s.name} onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, name: e.target.value } : v))} />
          <input type="number" placeholder="Max" value={s.max} onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, max: e.target.value } : v))} style={{ width: 70 }} />
          <input type="number" placeholder="Pass" value={s.pass} onChange={(e) => setSubs((x) => x.map((v, j) => j === i ? { ...v, pass: e.target.value } : v))} style={{ width: 70 }} />
        </div>
      ))}
      <div>
        <button type="button" onClick={() => setSubs((x) => [...x, { name: '', max: '100', pass: '33' }])}>+ subject</button>{' '}
        <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create template'}</button>
      </div>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
