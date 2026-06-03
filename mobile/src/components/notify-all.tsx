import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { WhatsAppButtons } from '@/components/whatsapp-buttons'

export type Recipient = { id: string; name: string; father: string | null; mother: string | null; message: string }

/** Step through recipients one at a time, opening WhatsApp for each (deep links can't blast in bulk). */
export function NotifyAll({ recipients, countryCode }: { recipients: Recipient[]; countryCode: string }) {
  const list = recipients.filter((r) => r.father || r.mother)
  const [open, setOpen] = useState(false)
  const [i, setI] = useState(0)
  if (list.length === 0) return null
  const idx = Math.min(i, list.length - 1)
  const r = list[idx]

  return (
    <div>
      <Button variant="outline" size="sm" onClick={() => { setOpen((o) => !o); setI(0) }}>
        <MessageCircle className="size-4" /> Notify all on WhatsApp ({list.length})
      </Button>
      {open && (
        <Card className="mt-2">
          <CardContent className="flex flex-wrap items-center gap-3 pt-6">
            <div className="min-w-0 text-sm">
              <div className="font-medium">{r.name}</div>
              <div className="text-muted-foreground">{idx + 1} of {list.length}</div>
            </div>
            <WhatsAppButtons father={r.father} mother={r.mother} message={r.message} countryCode={countryCode} />
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" size="sm" disabled={idx === 0} onClick={() => setI(idx - 1)}>Prev</Button>
              <Button variant="outline" size="sm" disabled={idx >= list.length - 1} onClick={() => setI(idx + 1)}>Next</Button>
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Done</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
