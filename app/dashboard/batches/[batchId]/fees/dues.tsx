'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatMoney } from '@/lib/fees/status'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export type DueRow = {
  invoice_id: string; student_id: string; student_name: string; title: string | null
  amount: number; due_date: string | null; paid: number; balance: number
  status: 'pending' | 'partial' | 'paid'; overdue: boolean
}

function statusBadge(status: DueRow['status'], overdue: boolean) {
  if (status === 'paid') {
    return (
      <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600">
        {status}
      </Badge>
    )
  }
  if (status === 'partial') {
    return (
      <Badge variant="secondary" className="bg-amber-500/10 text-amber-600">
        {status}{overdue ? ' (overdue)' : ''}
      </Badge>
    )
  }
  // pending / unpaid
  return (
    <Badge variant="secondary" className="bg-red-500/10 text-red-600">
      {status}{overdue ? ' (overdue)' : ''}
    </Badge>
  )
}

export function Dues({ rows }: { rows: DueRow[] }) {
  const router = useRouter()
  const supabase = createClient()
  const [payFor, setPayFor] = useState<DueRow | null>(null)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [receiptId, setReceiptId] = useState<string | null>(null)

  async function pay(e: React.FormEvent) {
    e.preventDefault()
    if (!payFor) return
    setError(null); setMsg(null)
    const { data, error } = await supabase.rpc('record_payment', {
      p_invoice_id: payFor.invoice_id, p_amount: Number(amount), p_method: method, p_reference: null, p_note: null,
    })
    if (error) { setError(error.message); return }
    const r = data as { receipt_no: string; payment_id: string }
    setMsg(`Recorded. Receipt ${r.receipt_no}.`)
    setReceiptId(r.payment_id)
    setPayFor(null); setAmount(''); router.refresh()
  }

  return (
    <div className="space-y-4">
      {msg && <p className="text-sm text-emerald-600">{msg}</p>}
      {receiptId && (
        <p className="text-sm">
          <a
            href={`/dashboard/receipts/${receiptId}`}
            target="_blank"
            className="text-primary underline underline-offset-4 hover:opacity-80"
          >
            View / print receipt →
          </a>
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Invoice</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.invoice_id}>
                  <TableCell>{r.student_name}</TableCell>
                  <TableCell>{r.title ?? r.invoice_id.slice(0, 8)}</TableCell>
                  <TableCell className="text-right">₹{formatMoney(Number(r.amount))}</TableCell>
                  <TableCell className="text-right">₹{formatMoney(Number(r.paid))}</TableCell>
                  <TableCell className="text-right">₹{formatMoney(Number(r.balance))}</TableCell>
                  <TableCell className="text-center">{statusBadge(r.status, r.overdue)}</TableCell>
                  <TableCell className="text-right">
                    {r.status !== 'paid' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setPayFor(r); setAmount(String(r.balance)) }}
                      >
                        Record payment
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    No invoices for this batch.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {payFor && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Record payment — {payFor.student_name} (balance ₹{formatMoney(Number(payFor.balance))})
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <form onSubmit={pay}>
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="pay-amount">Amount</Label>
                  <Input
                    id="pay-amount"
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={String(payFor.balance)}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="pay-method">Method</Label>
                  <select
                    id="pay-method"
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
                  >
                    <option value="cash">cash</option>
                    <option value="upi">upi</option>
                    <option value="cheque">cheque</option>
                    <option value="bank">bank</option>
                    <option value="other">other</option>
                  </select>
                </div>
                <Button type="submit">Save payment</Button>
                <Button type="button" variant="outline" onClick={() => setPayFor(null)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
