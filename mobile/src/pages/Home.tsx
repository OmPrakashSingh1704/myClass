import { Link } from 'react-router-dom'
import { Users, Wallet, FileText, Settings as SettingsIcon, ChevronRight } from 'lucide-react'
import { Card } from '@/components/ui/card'

const TILES = [
  { to: '/batches', label: 'Batches & students', desc: 'Rosters, attendance and enrolment', icon: Users },
  { to: '/fees', label: 'Fees', desc: 'Plans, invoices and payments', icon: Wallet },
  { to: '/templates', label: 'Marksheet templates', desc: 'Reusable exam subject sets', icon: FileText },
  { to: '/settings', label: 'Settings', desc: 'Institute name and preferences', icon: SettingsIcon },
]

export function Home() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">MyClass</h1>
        <p className="text-sm text-muted-foreground">Your coaching, on this device — fully offline.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {TILES.map(({ to, label, desc, icon: Icon }) => (
          <Link key={to} to={to} className="group">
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
