import Link from 'next/link'
import { requireProfile } from '@/lib/auth'
import { Card } from '@/components/ui/card'
import {
  Users, Wallet, FileText, GraduationCap, Bell, CalendarCheck, ChevronRight,
} from 'lucide-react'

const ROLE_GREETING: Record<string, string> = {
  admin: 'Manage your institute, teachers, students, fees, and notices.',
  teacher: 'Take attendance and manage your batches.',
  parent: "View your child's attendance, fees, and notices.",
  student: 'View your attendance, marks, and notices.',
}

type Tile = { href: string; label: string; desc: string; icon: React.ComponentType<{ className?: string }> }

function tilesFor(role: string): Tile[] {
  const notices: Tile = { href: '/dashboard/notices', label: 'Notices', desc: 'Announcements for your institute', icon: Bell }
  if (role === 'admin') {
    return [
      { href: '/dashboard/batches', label: 'Batches & students', desc: 'Rosters, attendance and enrolment', icon: Users },
      { href: '/dashboard/fees', label: 'Fees & plans', desc: 'Plans, invoices and payments', icon: Wallet },
      { href: '/dashboard/templates', label: 'Marksheet templates', desc: 'Reusable exam subject sets', icon: FileText },
      { href: '/dashboard/students', label: 'Students & logins', desc: 'Provision parent / student access', icon: GraduationCap },
      notices,
    ]
  }
  if (role === 'teacher') {
    return [
      { href: '/dashboard/batches', label: 'Batches & students', desc: 'Your batches, rosters and attendance', icon: Users },
      notices,
    ]
  }
  return [
    { href: '/dashboard/me/attendance', label: 'Attendance', desc: 'Daily attendance record', icon: CalendarCheck },
    { href: '/dashboard/me/fees', label: 'Fees', desc: 'Invoices and payment status', icon: Wallet },
    { href: '/dashboard/me/marks', label: 'Marks', desc: 'Exam results and marksheets', icon: FileText },
    notices,
  ]
}

export default async function DashboardPage() {
  const profile = await requireProfile()
  const tiles = tilesFor(profile.role)

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome{profile.full_name ? `, ${profile.full_name}` : ''}
        </h1>
        <p className="text-sm text-muted-foreground">{ROLE_GREETING[profile.role]}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {tiles.map(({ href, label, desc, icon: Icon }) => (
          <Link key={href} href={href} className="group">
            <Card className="flex-row items-center gap-4 p-4 transition-colors hover:border-primary/40 hover:bg-muted/40">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{label}</div>
                <div className="truncate text-sm text-muted-foreground">{desc}</div>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Card>
          </Link>
        ))}
      </div>
    </section>
  )
}
