'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'

export function DownloadMarksheet({ examId, studentId }: { examId: string; studentId: string }) {
  const supabase = createClient()
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('marksheet', { body: { exam_id: examId, student_id: studentId } })
    setBusy(false)
    if (error) return
    const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: 'application/pdf' })
    const href = URL.createObjectURL(blob); const a = document.createElement('a')
    a.href = href; a.download = 'marksheet.pdf'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(href)
  }
  return (
    <Button variant="outline" size="sm" onClick={go} disabled={busy}>
      {busy ? '…' : 'Marksheet'}
    </Button>
  )
}
