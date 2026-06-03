'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'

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
    <div className="flex items-center gap-3">
      <Button variant="outline" size="sm" onClick={download} disabled={busy}>
        {busy ? 'Generating…' : 'Download report'}
      </Button>
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
    </div>
  )
}
