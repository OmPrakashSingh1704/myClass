import { useEffect, useState, type FormEvent } from 'react'
import { useDb } from '@/db/provider'
import { listPlans, createPlan, deletePlan, type FeePlan, type FeePeriod } from '@/repositories/fees'
import { formatMoney } from '@/lib/fees'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'

const SELECT_CLS =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]'

const PERIODS: FeePeriod[] = ['one_time', 'monthly', 'quarterly', 'yearly']

export function Fees() {
  const db = useDb()
  const [plans, setPlans] = useState<FeePlan[]>([])
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [period, setPeriod] = useState<FeePeriod>('monthly')
  const [busy, setBusy] = useState(false)

  const reload = () => void listPlans(db).then(setPlans)
  useEffect(() => { reload() }, [db])

  async function add(e: FormEvent) {
    e.preventDefault()
    const amt = Number(amount)
    if (!name.trim() || !(amt >= 0)) return
    setBusy(true)
    await createPlan(db, { name, amount: amt, period })
    setName(''); setAmount(''); setPeriod('monthly'); setBusy(false)
    reload()
  }

  async function del(id: string) {
    await deletePlan(db, id)
    reload()
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fees</h1>
        <p className="text-sm text-muted-foreground">Reusable fee plans. Generate invoices from a batch.</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={add} className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="p-name">Plan name</Label>
              <Input id="p-name" placeholder="e.g. Monthly tuition" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="p-amount">Amount</Label>
              <Input id="p-amount" type="number" min="0" step="0.01" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="p-period">Period</Label>
              <select id="p-period" className={SELECT_CLS} value={period} onChange={(e) => setPeriod(e.target.value as FeePeriod)}>
                {PERIODS.map((p) => <option key={p} value={p}>{p.replace('_', ' ')}</option>)}
              </select>
            </div>
            <Button type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add plan'}</Button>
          </form>
        </CardContent>
      </Card>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Plan</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Period</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {plans.map((p) => (
            <TableRow key={p.id}>
              <TableCell>{p.name}</TableCell>
              <TableCell>{formatMoney(Number(p.amount))}</TableCell>
              <TableCell>{p.period.replace('_', ' ')}</TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="sm" onClick={() => del(p.id)}>Delete</Button>
              </TableCell>
            </TableRow>
          ))}
          {plans.length === 0 && (
            <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No plans yet.</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  )
}
