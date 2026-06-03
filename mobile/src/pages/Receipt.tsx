import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useDb } from '@/db/provider'
import { getReceipt } from '@/repositories/fees'
import { getSettings, type Settings } from '@/repositories/settings'
import { formatMoney } from '@/lib/fees'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

type ReceiptData = Awaited<ReturnType<typeof getReceipt>>

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between border-b py-1 text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-medium">{v}</span>
    </div>
  )
}

export function Receipt() {
  const db = useDb()
  const { paymentId = '' } = useParams()
  const [r, setR] = useState<ReceiptData>(null)
  const [settings, setSettings] = useState<Settings | null>(null)

  useEffect(() => {
    void (async () => {
      setR(await getReceipt(db, paymentId))
      setSettings(await getSettings(db))
    })()
  }, [db, paymentId])

  if (!r) {
    return (
      <section className="space-y-6">
        <p className="text-sm text-muted-foreground">Receipt not found.</p>
      </section>
    )
  }

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <h1 className="text-2xl font-semibold tracking-tight">Receipt {r.receipt_no}</h1>
        <Button variant="outline" onClick={() => window.print()}>Print</Button>
      </div>
      <Card className="mx-auto max-w-md print:border-none print:shadow-none">
        <CardContent className="space-y-2 pt-6">
          <div className="pb-2 text-center">
            <div className="text-lg font-semibold">{settings?.institute_name || 'MyClass'}</div>
            {settings?.teacher_name && <div className="text-sm text-muted-foreground">{settings.teacher_name}</div>}
          </div>
          <Row k="Receipt no" v={r.receipt_no} />
          <Row k="Student" v={r.student_name} />
          <Row k="Invoice" v={r.invoice_title ?? '—'} />
          <Row k="Invoice amount" v={formatMoney(Number(r.invoice_amount))} />
          <Row k="Paid now" v={formatMoney(Number(r.amount))} />
          <Row k="Method" v={r.method} />
          <Row k="Date" v={r.paid_at} />
          <p className="pt-3 text-center text-xs text-muted-foreground">
            Use your browser’s Print to save/print this receipt.
          </p>
        </CardContent>
      </Card>
    </section>
  )
}
