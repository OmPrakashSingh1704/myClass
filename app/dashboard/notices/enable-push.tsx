'use client'
import { useState } from 'react'
import { enablePush } from '@/lib/push/subscribe'
import { Button } from '@/components/ui/button'

export function EnablePush() {
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div className="flex items-center gap-3">
      <Button
        variant="outline"
        size="sm"
        onClick={async () => { setBusy(true); setMsg(await enablePush()); setBusy(false) }}
        disabled={busy}
      >
        {busy ? 'Enabling…' : 'Enable notifications'}
      </Button>
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
    </div>
  )
}
