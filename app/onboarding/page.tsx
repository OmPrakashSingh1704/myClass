'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function OnboardingPage() {
  const router = useRouter()
  const supabase = createClient()
  const [name, setName] = useState('')
  const [owner, setOwner] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.rpc('create_institute', {
      institute_name: name, owner_full_name: owner || null,
    })
    if (error) { setError(error.message); setBusy(false); return }
    // Force a token refresh so new institute_id/user_role claims are issued.
    await supabase.auth.refreshSession()
    router.push('/dashboard')
  }

  return (
    <main style={{ maxWidth: 420, margin: '4rem auto', fontFamily: 'system-ui' }}>
      <h1>Create your institute</h1>
      <form onSubmit={submit}>
        <input required placeholder="Institute name"
               value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Your name"
               value={owner} onChange={(e) => setOwner(e.target.value)} />
        <button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create institute'}</button>
      </form>
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
    </main>
  )
}
