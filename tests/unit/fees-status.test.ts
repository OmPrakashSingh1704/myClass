import { describe, it, expect } from 'vitest'
import { deriveInvoiceStatus, formatMoney } from '@/lib/fees/status'

describe('deriveInvoiceStatus', () => {
  it('pending when nothing paid', () => {
    expect(deriveInvoiceStatus(1000, 0, '2999-01-01')).toMatchObject({ balance: 1000, status: 'pending', overdue: false })
  })
  it('partial when some paid', () => {
    expect(deriveInvoiceStatus(1000, 400, '2999-01-01')).toMatchObject({ balance: 600, status: 'partial' })
  })
  it('paid when fully covered', () => {
    expect(deriveInvoiceStatus(1000, 1000, '2000-01-01')).toMatchObject({ balance: 0, status: 'paid', overdue: false })
  })
  it('overdue when balance remains and due date is past', () => {
    expect(deriveInvoiceStatus(1000, 200, '2000-01-01')).toMatchObject({ status: 'partial', overdue: true })
  })
  it('not overdue when due_date is null', () => {
    expect(deriveInvoiceStatus(1000, 0, null).overdue).toBe(false)
  })
})

describe('formatMoney', () => {
  it('formats with 2 decimals', () => {
    expect(formatMoney(1500)).toBe('1500.00')
    expect(formatMoney(1500.5)).toBe('1500.50')
  })
})
