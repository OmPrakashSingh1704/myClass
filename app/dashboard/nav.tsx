'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Users, Wallet, FileText, GraduationCap, Bell, CalendarCheck,
} from 'lucide-react'
import { cn } from '@/lib/utils'

type Role = 'admin' | 'teacher' | 'parent' | 'student'
type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }> }

function itemsFor(role: Role): Item[] {
  const dashboard: Item = { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }
  const batches: Item = { href: '/dashboard/batches', label: 'Batches', icon: Users }
  const notices: Item = { href: '/dashboard/notices', label: 'Notices', icon: Bell }

  if (role === 'admin') {
    return [
      dashboard,
      batches,
      { href: '/dashboard/fees', label: 'Fees', icon: Wallet },
      { href: '/dashboard/templates', label: 'Marksheet templates', icon: FileText },
      { href: '/dashboard/students', label: 'Students & logins', icon: GraduationCap },
      notices,
    ]
  }
  if (role === 'teacher') {
    return [dashboard, batches, notices]
  }
  // parent / student portal
  return [
    dashboard,
    { href: '/dashboard/me/attendance', label: 'Attendance', icon: CalendarCheck },
    { href: '/dashboard/me/fees', label: 'Fees', icon: Wallet },
    { href: '/dashboard/me/marks', label: 'Marks', icon: FileText },
    notices,
  ]
}

export function DashboardNav({ role, orientation = 'vertical' }: { role: Role; orientation?: 'vertical' | 'horizontal' }) {
  const pathname = usePathname()
  const items = itemsFor(role)
  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href)

  return (
    <nav
      className={cn(
        'flex gap-1',
        orientation === 'vertical' ? 'flex-1 flex-col' : 'flex-row overflow-x-auto',
      )}
    >
      {items.map(({ href, label, icon: Icon }) => {
        const active = isActive(href)
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
              active
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Icon className="size-4 shrink-0" />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
