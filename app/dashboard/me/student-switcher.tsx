'use client'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import type { MyStudent } from '@/lib/portal/my-students'

export function StudentSwitcher({ students, current }: { students: MyStudent[]; current: string }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams()
  if (students.length <= 1) return null
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground">Child:</span>
      <select
        value={current}
        onChange={(e) => {
          const params = new URLSearchParams(sp.toString()); params.set('studentId', e.target.value)
          router.push(`${pathname}?${params.toString()}`)
        }}
        className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
      >
        {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </div>
  )
}
