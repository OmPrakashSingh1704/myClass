'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function OnboardingForm() {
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
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="institute">Institute name</Label>
        <Input
          id="institute"
          required
          placeholder="Institute name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="owner">Your name <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input
          id="owner"
          placeholder="Your name"
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
        />
      </div>
      <Button type="submit" disabled={busy} className="w-full">
        {busy ? (<><Loader2 className="size-4 animate-spin" /> Creating…</>) : 'Create institute'}
      </Button>
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}
