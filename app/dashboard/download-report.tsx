'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function DownloadReport({ studentId }: { studentId: string }) {
  const supabase = createClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function download() {
    setBusy(true); setError(null)
    const { data, error } = await supabase.functions.invoke('student-report', { body: { student_id: studentId } })
    setBusy(false)
    if (error) { setError(error.message); return }
    const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: 'application/pdf' })
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href; a.download = 'student-report.pdf'; document.body.appendChild(a); a.click()
    a.remove(); URL.revokeObjectURL(href)
  }

  return (
    <p>
      <button onClick={download} disabled={busy}>{busy ? 'Generating…' : 'Download report (PDF)'}</button>{' '}
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </p>
  )
}
