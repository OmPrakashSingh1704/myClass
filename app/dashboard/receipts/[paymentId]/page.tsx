import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { formatMoney } from '@/lib/fees/status'

export default async function ReceiptPage({ params }: { params: Promise<{ paymentId: string }> }) {
  await requireProfile()
  const { paymentId } = await params
  const supabase = await createClient()

  const { data: pay } = await supabase
    .from('fee_payments')
    .select('id, amount, method, reference, receipt_no, paid_at, invoice:fee_invoices(title, amount, student:students(name, roll_no))')
    .eq('id', paymentId).maybeSingle()
  if (!pay) notFound()
  const inv: any = (pay as any).invoice
  const student: any = inv?.student

  return (
    <main style={{ maxWidth: 520, margin: '2rem auto', fontFamily: 'system-ui', border: '1px solid #ccc', padding: '1.5rem' }}>
      <h1 style={{ marginTop: 0 }}>Payment Receipt</h1>
      <p><strong>Receipt No:</strong> {pay.receipt_no}</p>
      <p><strong>Date:</strong> {new Date(pay.paid_at as string).toLocaleString()}</p>
      <hr />
      <p><strong>Student:</strong> {student?.name}{student?.roll_no ? ` (Roll ${student.roll_no})` : ''}</p>
      <p><strong>Invoice:</strong> {inv?.title ?? '—'}</p>
      <p><strong>Amount paid:</strong> ₹{formatMoney(Number(pay.amount))}</p>
      <p><strong>Method:</strong> {pay.method}{pay.reference ? ` · Ref ${pay.reference}` : ''}</p>
      <hr />
      <p style={{ color: '#666', fontSize: 12 }}>Use your browser's Print to save/print this receipt.</p>
    </main>
  )
}
