'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Plan = { id: string; name: string }
type Batch = { id: string; name: string }

export function GenerateForm({ plans, batches }: { plans: Plan[]; batches: Batch[] }) {
  const router = useRouter()
  const supabase = createClient()
  const [planId, setPlanId] = useState('')
  const [batchId, setBatchId] = useState('')
  const [due, setDue] = useState('')
  const [period, setPeriod] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setMsg(null)
    const { data, error } = await supabase.rpc('generate_invoices', {
      p_plan_id: planId, p_batch_id: batchId, p_due_date: due || null, p_period_label: period || null,
    })
    if (error) { setError(error.message); return }
    const r = data as { created: number; skipped: number }
    setMsg(`Generated ${r.created}, skipped ${r.skipped}.`)
    router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '1rem 0' }}>
      <select required value={planId} onChange={(e) => setPlanId(e.target.value)}>
        <option value="">Plan…</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <select required value={batchId} onChange={(e) => setBatchId(e.target.value)}>
        <option value="">Batch…</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      <input required placeholder="Period (e.g. 2026-06)" value={period} onChange={(e) => setPeriod(e.target.value)} />
      <button type="submit">Generate invoices</button>
      {msg && <span style={{ color: 'green' }}>{msg}</span>}
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
