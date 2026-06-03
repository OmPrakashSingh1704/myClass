'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { GraduationCap, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setBusy(true)
    const { error } = await supabase.auth.signInWithOtp({ email })
    setBusy(false)
    if (error) setError(error.message); else setSent(true)
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setBusy(true)
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
    if (error) { setError(error.message); setBusy(false); return }
    router.push('/dashboard')
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <GraduationCap className="size-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">MyClass Online</h1>
          <p className="text-sm text-muted-foreground">Coaching, organised.</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{sent ? 'Enter your code' : 'Sign in'}</CardTitle>
            <CardDescription>
              {sent ? (
                <>We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>.</>
              ) : (
                'We’ll email you a one-time code — no password needed.'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!sent ? (
              <form onSubmit={sendCode} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? (<><Loader2 className="size-4 animate-spin" /> Sending…</>) : 'Send code'}
                </Button>
              </form>
            ) : (
              <form onSubmit={verify} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="code">Verification code</Label>
                  <Input
                    id="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    placeholder="6-digit code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="text-center text-base tracking-widest"
                  />
                </div>
                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? (<><Loader2 className="size-4 animate-spin" /> Verifying…</>) : 'Verify'}
                </Button>
                <button
                  type="button"
                  onClick={() => { setSent(false); setCode(''); setError(null) }}
                  className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Use a different email
                </button>
              </form>
            )}
            {error && (
              <p role="alert" className="mt-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
