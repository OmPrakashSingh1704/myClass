'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatMoney } from '@/lib/fees/status'

export type DueRow = {
  invoice_id: string; student_id: string; student_name: string; title: string | null
  amount: number; due_date: string | null; paid: number; balance: number
  status: 'pending' | 'partial' | 'paid'; overdue: boolean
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
    <div>
      {msg && <p style={{ color: 'green' }}>{msg}</p>}
      {receiptId && <p><a href={`/dashboard/receipts/${receiptId}`} target="_blank">View / print receipt →</a></p>}
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>
          <th align="left">Student</th><th align="left">Invoice</th><th>Amount</th><th>Paid</th>
          <th>Balance</th><th>Status</th><th />
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.invoice_id} style={{ borderTop: '1px solid #eee' }}>
              <td>{r.student_name}</td><td>{r.title ?? r.invoice_id.slice(0, 8)}</td>
              <td align="center">{formatMoney(Number(r.amount))}</td>
              <td align="center">{formatMoney(Number(r.paid))}</td>
              <td align="center">{formatMoney(Number(r.balance))}</td>
              <td align="center" style={{ color: r.overdue ? 'crimson' : undefined }}>
                {r.status}{r.overdue ? ' (overdue)' : ''}
              </td>
              <td align="right">
                {r.status !== 'paid' && <button onClick={() => { setPayFor(r); setAmount(String(r.balance)) }}>Record payment</button>}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={7} style={{ color: '#666' }}>No invoices for this batch.</td></tr>}
        </tbody>
      </table>

      {payFor && (
        <form onSubmit={pay} style={{ marginTop: '1rem', padding: '0.75rem', border: '1px solid #ddd' }}>
          <strong>Record payment — {payFor.student_name} (balance {formatMoney(Number(payFor.balance))})</strong>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <input required type="number" min="0.01" step="0.01" max={String(payFor.balance)}
                   value={amount} onChange={(e) => setAmount(e.target.value)} />
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="cash">cash</option><option value="upi">upi</option>
              <option value="cheque">cheque</option><option value="bank">bank</option><option value="other">other</option>
            </select>
            <button type="submit">Save payment</button>
            <button type="button" onClick={() => setPayFor(null)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}
