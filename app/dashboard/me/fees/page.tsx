import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveMyStudents } from '@/lib/portal/my-students'
import { StudentSwitcher } from '../student-switcher'
import { formatMoney } from '@/lib/fees/status'
import { DownloadReport } from '../../download-report'

export default async function MyFeesPage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  await requireProfile()
  const { studentId } = await searchParams
  const mine = await resolveMyStudents()
  if (mine.length === 0) return <section><h1>Fees</h1><p>No student linked to your account.</p></section>
  const current = mine.find((s) => s.id === studentId) ?? mine[0]

  const supabase = await createClient()
  const { data: bals } = await supabase
    .from('fee_invoice_balances').select('invoice_id, title, amount, paid, balance, status, overdue')
    .eq('student_id', current.id)

  return (
    <section>
      <h1>Fees — {current.name}</h1>
      <StudentSwitcher students={mine} current={current.id} />
      <DownloadReport studentId={current.id} />
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th align="left">Invoice</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
        <tbody>
          {(bals ?? []).map((b: any) => (
            <tr key={b.invoice_id} style={{ borderTop: '1px solid #eee' }}>
              <td>{b.title ?? '—'}</td><td align="center">{formatMoney(Number(b.amount))}</td>
              <td align="center">{formatMoney(Number(b.paid))}</td><td align="center">{formatMoney(Number(b.balance))}</td>
              <td align="center" style={{ color: b.overdue ? 'crimson' : undefined }}>{b.status}{b.overdue ? ' (overdue)' : ''}</td>
            </tr>
          ))}
          {(bals ?? []).length === 0 && <tr><td colSpan={5} style={{ color: '#666' }}>No invoices.</td></tr>}
        </tbody>
      </table>
    </section>
  )
}
