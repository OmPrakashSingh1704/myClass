'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function NewBatchForm() {
  const router = useRouter()
  const supabase = createClient()
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [schedule, setSchedule] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.rpc('create_batch', {
      p_name: name, p_subject: subject || null, p_schedule: schedule || null,
    })
    setBusy(false)
    if (error) { setError(error.message); return }
    setName(''); setSubject(''); setSchedule('')
    router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '1rem 0' }}>
      <input required placeholder="Batch name" value={name} onChange={(e) => setName(e.target.value)} />
      <input placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
      <input placeholder="Schedule" value={schedule} onChange={(e) => setSchedule(e.target.value)} />
      <button type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add batch'}</button>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
