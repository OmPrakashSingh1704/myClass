import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveMyStudents, signedPhotoUrl } from '@/lib/portal/my-students'
import { StudentSwitcher } from '../student-switcher'
import { PortalHeader } from '../portal-header'
import { formatMoney } from '@/lib/fees/status'
import { DownloadReport } from '../../download-report'
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'

function FeeStatusBadge({ status, overdue }: { status: string; overdue: boolean }) {
  const label = `${status}${overdue ? ' (overdue)' : ''}`
  const lc = status?.toLowerCase() ?? ''
  if (lc === 'paid') return <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white">{label}</Badge>
  if (lc === 'partial') return <Badge className="bg-amber-500 hover:bg-amber-600 text-white">{label}</Badge>
  return <Badge className="bg-red-500 hover:bg-red-600 text-white">{label}</Badge>
}

export default async function MyFeesPage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  await requireProfile()
  const { studentId } = await searchParams
  const mine = await resolveMyStudents()
  if (mine.length === 0) return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fees</h1>
      </div>
      <p className="text-sm text-muted-foreground">No student linked to your account.</p>
    </section>
  )
  const current = mine.find((s) => s.id === studentId) ?? mine[0]
  const photoUrl = await signedPhotoUrl(current.photo_path)

  const supabase = await createClient()
  const { data: bals } = await supabase
    .from('fee_invoice_balances').select('invoice_id, title, amount, paid, balance, status, overdue')
    .eq('student_id', current.id)

  return (
    <section className="space-y-6">
      <PortalHeader title={`Fees — ${current.name}`} subtitle="Your fee invoices and payment status." name={current.name} photoUrl={photoUrl} />
      <StudentSwitcher students={mine} current={current.id} />
      <DownloadReport studentId={current.id} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invoice</TableHead>
            <TableHead className="text-center">Amount</TableHead>
            <TableHead className="text-center">Paid</TableHead>
            <TableHead className="text-center">Balance</TableHead>
            <TableHead className="text-center">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(bals ?? []).map((b: any) => (
            <TableRow key={b.invoice_id}>
              <TableCell>{b.title ?? '—'}</TableCell>
              <TableCell className="text-center">{formatMoney(Number(b.amount))}</TableCell>
              <TableCell className="text-center">{formatMoney(Number(b.paid))}</TableCell>
              <TableCell className="text-center">{formatMoney(Number(b.balance))}</TableCell>
              <TableCell className="text-center">
                <FeeStatusBadge status={b.status} overdue={!!b.overdue} />
              </TableCell>
            </TableRow>
          ))}
          {(bals ?? []).length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="text-muted-foreground">No invoices.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  )
}
