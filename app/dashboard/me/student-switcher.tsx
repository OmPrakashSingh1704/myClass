'use client'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import type { MyStudent } from '@/lib/portal/my-students'

export function StudentSwitcher({ students, current }: { students: MyStudent[]; current: string }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams()
  if (students.length <= 1) return null
  return (
    <p>
      Child:{' '}
      <select value={current} onChange={(e) => {
        const params = new URLSearchParams(sp.toString()); params.set('studentId', e.target.value)
        router.push(`${pathname}?${params.toString()}`)
      }}>
        {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </p>
  )
}
