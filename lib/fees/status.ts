export type InvoiceStatus = 'pending' | 'partial' | 'paid'

export type DerivedStatus = {
  balance: number
  status: InvoiceStatus
  overdue: boolean
}

/** Mirror of the fee_invoice_balances SQL view. `today` defaults to now (UTC date). Pure. */
export function deriveInvoiceStatus(
  amount: number,
  paid: number,
  dueDate: string | null,
  today: string = new Date().toISOString().slice(0, 10),
): DerivedStatus {
  const balance = Math.round((amount - paid) * 100) / 100
  const status: InvoiceStatus = balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'pending'
  const overdue = balance > 0 && dueDate !== null && dueDate < today
  return { balance, status, overdue }
}

export function formatMoney(n: number): string {
  return n.toFixed(2)
}
