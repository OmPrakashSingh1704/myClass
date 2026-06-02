'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const { error } = await supabase.auth.signInWithOtp({ email })
    if (error) setError(error.message); else setSent(true)
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
    if (error) { setError(error.message); return }
    router.push('/dashboard')
  }

  return (
    <main style={{ maxWidth: 360, margin: '4rem auto', fontFamily: 'system-ui' }}>
      <h1>MyClass Online — Sign in</h1>
      {!sent ? (
        <form onSubmit={sendCode}>
          <input type="email" required placeholder="you@example.com"
                 value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit">Send code</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <input inputMode="numeric" required placeholder="6-digit code"
                 value={code} onChange={(e) => setCode(e.target.value)} />
          <button type="submit">Verify</button>
        </form>
      )}
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
    </main>
  )
}
