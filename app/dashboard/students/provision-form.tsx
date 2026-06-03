'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { provisionMember } from './actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'

export function ProvisionForm({ studentId }: { studentId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<'student' | 'parent'>('student')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const r = await provisionMember({ email, full_name: name, role, student_id: studentId })
      setMsg(`Login created for ${r.email}. They can sign in via OTP.`)
      setEmail(''); setName(''); router.refresh()
    } catch (err: any) {
      setMsg(err?.message ?? 'Failed')
    } finally { setBusy(false) }
  }

  if (!open) return <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Add login</Button>
  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`email-${studentId}`}>Email</Label>
            <Input
              id={`email-${studentId}`}
              required
              type="email"
              placeholder="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`name-${studentId}`}>Name</Label>
            <Input
              id={`name-${studentId}`}
              placeholder="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`role-${studentId}`}>Role</Label>
            <select
              id={`role-${studentId}`}
              value={role}
              onChange={(e) => setRole(e.target.value as 'student' | 'parent')}
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
            >
              <option value="student">student</option>
              <option value="parent">parent</option>
            </select>
          </div>
          <Button type="submit" disabled={busy}>{busy ? '…' : 'Create'}</Button>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>x</Button>
          {msg && (
            msg.startsWith('Login created') ? (
              <p className="text-sm text-emerald-600">{msg}</p>
            ) : (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{msg}</p>
            )
          )}
        </form>
      </CardContent>
    </Card>
  )
}
