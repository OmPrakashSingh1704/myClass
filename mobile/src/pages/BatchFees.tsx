import { useEffect, useState, type FormEvent } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useDb } from '@/db/provider'
import { getBatch, type Batch } from '@/repositories/batches'
import { listPlans, generateInvoices, listDues, recordPayment, type Due, type FeePlan } from '@/repositories/fees'
import { getSettings, type Settings } from '@/repositories/settings'
import { formatMoney } from '@/lib/fees'
import { WhatsAppButtons } from '@/components/whatsapp-buttons'
import { NotifyAll } from '@/components/notify-all'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'

const SELECT_CLS =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]'
const METHODS = ['cash', 'upi', 'cheque', 'bank', 'other']

function StatusBadge({ d }: { d: Due }) {
  const label = `${d.status}${d.overdue ? ' (overdue)' : ''}`
  const cls = d.status === 'paid' ? 'bg-emerald-500 hover:bg-emerald-600'
    : d.status === 'partial' ? 'bg-amber-500 hover:bg-amber-600'
    : 'bg-red-500 hover:bg-red-600'
  return <Badge className={`${cls} text-white`}>{label}</Badge>
}

export function BatchFees() {
  const db = useDb()
  const navigate = useNavigate()
  const { id = '' } = useParams()
  const [batch, setBatch] = useState<Batch | null>(null)
  const [plans, setPlans] = useState<FeePlan[]>([])
  const [dues, setDues] = useState<Due[]>([])
  const [planId, setPlanId] = useState('')
  const [periodLabel, setPeriodLabel] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [paying, setPaying] = useState<Due | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('cash')
  const [settings, setSettings] = useState<Settings | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    setBatch(await getBatch(db, id))
    setPlans(await listPlans(db))
    setDues(await listDues(db, id))
    setSettings(await getSettings(db))
  }
  useEffect(() => { void reload() }, [db, id])

  async function generate(e: FormEvent) {
    e.preventDefault(); setError(null); setMsg(null)
    if (!planId || !periodLabel.trim()) { setError('Pick a plan and a period label.'); return }
    try {
      const r = await generateInvoices(db, planId, id, { dueDate: dueDate || null, periodLabel })
      setMsg(`Generated ${r.created}, skipped ${r.skipped}.`)
      setPeriodLabel(''); setDueDate('')
      await reload()
    } catch (err) { setError(String((err as Error)?.message ?? err)) }
  }

  function startPay(d: Due) {
    setPaying(d)
    setPayAmount(String(d.balance))
    setPayMethod('cash')
    setError(null); setMsg(null)
  }

  async function pay(e: FormEvent) {
    e.preventDefault(); setError(null)
    if (!paying) return
    try {
      const { paymentId } = await recordPayment(db, paying.invoice_id, { amount: Number(payAmount), method: payMethod })
      navigate(`/receipt/${paymentId}`)
    } catch (err) { setError(String((err as Error)?.message ?? err)) }
  }

  const feeMsg = (d: Due) =>
    `${settings?.institute_name || 'MyClass'}\nFee reminder for ${d.student_name}\n${d.title ?? 'Fees'}: pending ${formatMoney(d.balance)} (of ${formatMoney(d.amount)}).`

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fees — {batch?.name ?? ''}</h1>
        <p className="text-sm text-muted-foreground">Generate invoices and record payments.</p>
      </div>

      <NotifyAll
        countryCode={settings?.country_code ?? '91'}
        recipients={dues.filter((d) => d.balance > 0).map((d) => ({
          id: d.invoice_id, name: d.student_name,
          father: d.father_phone, mother: d.mother_phone, message: feeMsg(d),
        }))}
      />

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={generate} className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="g-plan">Plan</Label>
              <select id="g-plan" className={SELECT_CLS} value={planId} onChange={(e) => setPlanId(e.target.value)}>
                <option value="">Plan…</option>
                {plans.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatMoney(Number(p.amount))})</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="g-period">Period label</Label>
              <Input id="g-period" placeholder="e.g. June 2026" value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="g-due">Due date</Label>
              <Input id="g-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <Button type="submit">Generate invoices</Button>
          </form>
        </CardContent>
      </Card>

      {paying && (
        <Card>
          <CardContent className="pt-6">
            <form onSubmit={pay} className="flex flex-wrap items-end gap-3">
              <div className="text-sm">
                <div className="font-medium">{paying.student_name}</div>
                <div className="text-muted-foreground">Balance {formatMoney(paying.balance)}</div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pay-amount">Amount</Label>
                <Input id="pay-amount" type="number" min="0" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pay-method">Method</Label>
                <select id="pay-method" className={SELECT_CLS} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <Button type="submit">Save payment</Button>
              <Button type="button" variant="outline" onClick={() => setPaying(null)}>Cancel</Button>
            </form>
          </CardContent>
        </Card>
      )}

      {msg && <p className="text-sm text-emerald-600">{msg}</p>}
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Student</TableHead>
            <TableHead>Invoice</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Paid</TableHead>
            <TableHead>Balance</TableHead>
            <TableHead>Status</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {dues.map((d) => (
            <TableRow key={d.invoice_id}>
              <TableCell>{d.student_name}</TableCell>
              <TableCell>{d.title ?? '—'}</TableCell>
              <TableCell>{formatMoney(d.amount)}</TableCell>
              <TableCell>{formatMoney(d.paid)}</TableCell>
              <TableCell>{formatMoney(d.balance)}</TableCell>
              <TableCell><StatusBadge d={d} /></TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-2">
                  {d.balance > 0 && (
                    <WhatsAppButtons
                      father={d.father_phone}
                      mother={d.mother_phone}
                      countryCode={settings?.country_code ?? '91'}
                      message={feeMsg(d)}
                    />
                  )}
                  {d.balance > 0 && <Button variant="outline" size="sm" onClick={() => startPay(d)}>Record payment</Button>}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {dues.length === 0 && (
            <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">No invoices for this batch.</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  )
}
