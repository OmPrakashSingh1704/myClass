import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { formatMoney } from '@/lib/fees/status'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from '@/components/ui/table'
import { PrintButton } from './print-button'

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
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Payment Receipt</h1>
          <p className="text-sm text-muted-foreground">Receipt No: {pay.receipt_no}</p>
        </div>
        <PrintButton />
      </div>

      <Card className="mx-auto max-w-lg print:shadow-none print:border-none">
        <CardHeader className="pb-2 text-center">
          <CardTitle className="text-lg">Payment Receipt</CardTitle>
          <p className="text-sm text-muted-foreground">
            {new Date(pay.paid_at as string).toLocaleString()}
          </p>
        </CardHeader>
        <CardContent>
          <Table>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium w-36">Receipt No</TableCell>
                <TableCell>{pay.receipt_no}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Student</TableCell>
                <TableCell>
                  {student?.name}{student?.roll_no ? ` (Roll ${student.roll_no})` : ''}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Invoice</TableCell>
                <TableCell>{inv?.title ?? '—'}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Amount paid</TableCell>
                <TableCell>₹{formatMoney(Number(pay.amount))}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Method</TableCell>
                <TableCell>
                  {pay.method}{pay.reference ? ` · Ref ${pay.reference}` : ''}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Date</TableCell>
                <TableCell>{new Date(pay.paid_at as string).toLocaleString()}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            Use your browser&#39;s Print to save/print this receipt.
          </p>
        </CardContent>
      </Card>
    </section>
  )
}
