import { requireProfile } from '@/lib/auth'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile() // redirects if unauth / no profile
  return (
    <div style={{ fontFamily: 'system-ui' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', padding: '0.75rem 1rem', borderBottom: '1px solid #ddd' }}>
        <strong>MyClass Online</strong>
        <span>{profile.full_name ?? 'User'} · {profile.role}</span>
      </header>
      <main style={{ padding: '1rem' }}>{children}</main>
    </div>
  )
}
