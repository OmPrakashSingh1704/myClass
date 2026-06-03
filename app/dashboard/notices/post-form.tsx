'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function PostForm() {
  const router = useRouter()
  const supabase = createClient()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setError('Not signed in.'); setBusy(false); return }
    const { data, error } = await supabase
      .from('notices').insert({ title, body: body || null, created_by: user.id }).select('id').single()
    if (error) { setError(error.message); setBusy(false); return }
    // Fire-and-forget push fan-out; ignore push errors (notice already saved).
    try { await supabase.functions.invoke('send-push', { body: { notice_id: data.id } }) } catch { /* noop */ }
    setTitle(''); setBody(''); setBusy(false); router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 520, margin: '1rem 0' }}>
      <input required placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea placeholder="Message" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
      <div><button type="submit" disabled={busy}>{busy ? 'Posting…' : 'Post notice'}</button></div>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
