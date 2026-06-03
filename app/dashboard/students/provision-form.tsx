'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { provisionMember } from './actions'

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

  if (!open) return <button onClick={() => setOpen(true)}>Add login</button>
  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <input required type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
      <select value={role} onChange={(e) => setRole(e.target.value as 'student' | 'parent')}>
        <option value="student">student</option><option value="parent">parent</option>
      </select>
      <button type="submit" disabled={busy}>{busy ? '…' : 'Create'}</button>
      <button type="button" onClick={() => setOpen(false)}>x</button>
      {msg && <span style={{ color: '#555' }}>{msg}</span>}
    </form>
  )
}
