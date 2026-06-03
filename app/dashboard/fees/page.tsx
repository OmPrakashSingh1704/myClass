import { redirect } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { formatMoney } from '@/lib/fees/status'
import { PlanForm } from './plan-form'
import { GenerateForm } from './generate-form'

export default async function FeesPage() {
  const profile = await requireProfile()
  if (profile.role !== 'admin') redirect('/dashboard')
  const supabase = await createClient()
  const { data: plans } = await supabase.from('fee_plans').select('id, name, amount, period').order('created_at')
  const { data: batches } = await supabase.from('batches').select('id, name').order('name')

  return (
    <section>
      <h1>Fees</h1>
      <h2>Plans</h2>
      <PlanForm />
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(plans ?? []).map((p) => (
          <li key={p.id} style={{ padding: '0.25rem 0' }}>{p.name} · ₹{formatMoney(Number(p.amount))} · {p.period}</li>
        ))}
        {(plans ?? []).length === 0 && <li>No plans yet.</li>}
      </ul>
      <h2>Generate invoices</h2>
      <GenerateForm plans={plans ?? []} batches={batches ?? []} />
    </section>
  )
}
