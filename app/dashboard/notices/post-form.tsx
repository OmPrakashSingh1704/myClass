'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'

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
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="notice-title">Title</Label>
            <Input
              id="notice-title"
              required
              placeholder="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5 w-full">
            <Label htmlFor="notice-body">Message</Label>
            <textarea
              id="notice-body"
              placeholder="Message"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              className="min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
            />
          </div>
          <Button type="submit" disabled={busy}>{busy ? 'Posting…' : 'Post notice'}</Button>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        </form>
      </CardContent>
    </Card>
  )
}
