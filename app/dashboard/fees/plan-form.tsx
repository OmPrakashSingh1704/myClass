'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function PlanForm() {
  const router = useRouter()
  const supabase = createClient()
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [period, setPeriod] = useState('monthly')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.from('fee_plans').insert({ name, amount: Number(amount), period })
    setBusy(false)
    if (error) { setError(error.message); return }
    setName(''); setAmount(''); setPeriod('monthly'); router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '1rem 0' }}>
      <input required placeholder="Plan name" value={name} onChange={(e) => setName(e.target.value)} />
      <input required type="number" min="0" step="0.01" placeholder="Amount"
             value={amount} onChange={(e) => setAmount(e.target.value)} />
      <select value={period} onChange={(e) => setPeriod(e.target.value)}>
        <option value="one_time">one_time</option><option value="monthly">monthly</option>
        <option value="quarterly">quarterly</option><option value="yearly">yearly</option>
      </select>
      <button type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add plan'}</button>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
