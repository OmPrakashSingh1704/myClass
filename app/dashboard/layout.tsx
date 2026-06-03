import { requireProfile } from '@/lib/auth'
import { GraduationCap, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { signOut } from './actions'
import { DashboardNav } from './nav'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile() // redirects if unauth / no profile
  const name = profile.full_name ?? 'User'
  const initials = name.trim().slice(0, 1).toUpperCase() || 'U'

  return (
    <div className="flex min-h-screen bg-muted/20">
      {/* Sidebar (desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-card px-3 py-4 md:flex">
        <div className="flex items-center gap-2 px-2 pb-4">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <GraduationCap className="size-5" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">MyClass Online</div>
            <div className="text-xs text-muted-foreground capitalize">{profile.role}</div>
          </div>
        </div>

        <DashboardNav role={profile.role} />

        <div className="mt-auto border-t pt-3">
          <div className="flex items-center gap-2 px-2 pb-2">
            <div className="flex size-8 items-center justify-center rounded-full bg-muted text-xs font-medium">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{name}</div>
              <div className="truncate text-xs text-muted-foreground capitalize">{profile.role}</div>
            </div>
          </div>
          <form action={signOut}>
            <Button variant="outline" size="sm" className="w-full justify-center">
              <LogOut className="size-4" /> Sign out
            </Button>
          </form>
        </div>
      </aside>

      {/* Content column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex flex-col gap-2 border-b bg-card px-4 py-3 md:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <GraduationCap className="size-4" />
              </div>
              <span className="text-sm font-semibold">MyClass Online</span>
            </div>
            <form action={signOut}>
              <Button variant="ghost" size="sm" aria-label="Sign out">
                <LogOut className="size-4" />
              </Button>
            </form>
          </div>
          <DashboardNav role={profile.role} orientation="horizontal" />
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  )
}
