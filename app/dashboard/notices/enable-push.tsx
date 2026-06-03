'use client'
import { useState } from 'react'
import { enablePush } from '@/lib/push/subscribe'

export function EnablePush() {
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <p>
      <button onClick={async () => { setBusy(true); setMsg(await enablePush()); setBusy(false) }} disabled={busy}>
        {busy ? 'Enabling…' : 'Enable notifications'}
      </button>{' '}
      {msg && <span style={{ color: '#555' }}>{msg}</span>}
    </p>
  )
}
