'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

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
    <form onSubmit={submit}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="gen-plan">Plan</Label>
          <select
            id="gen-plan"
            required
            value={planId}
            onChange={(e) => setPlanId(e.target.value)}
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
          >
            <option value="">Plan…</option>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="gen-batch">Batch</Label>
          <select
            id="gen-batch"
            required
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
          >
            <option value="">Batch…</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="gen-due">Due date</Label>
          <Input
            id="gen-due"
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="gen-period">Period</Label>
          <Input
            id="gen-period"
            required
            placeholder="Period (e.g. 2026-06)"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
        </div>
        <Button type="submit">Generate invoices</Button>
      </div>
      {msg && <p className="mt-2 text-sm text-emerald-600">{msg}</p>}
      {error && (
        <p role="alert" className="mt-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}
