import { requireProfile } from '@/lib/auth'

const ROLE_GREETING: Record<string, string> = {
  admin: 'Manage your institute, teachers, students, fees, and notices.',
  teacher: 'Take attendance and manage your batches.',
  parent: "View your child's attendance, fees, and notices.",
  student: 'View your attendance and notices.',
}

export default async function DashboardPage() {
  const profile = await requireProfile()
  return (
    <section>
      <h1>Welcome{profile.full_name ? `, ${profile.full_name}` : ''}</h1>
      <p>{ROLE_GREETING[profile.role]}</p>
      <p><a href="/dashboard/batches">→ Manage batches &amp; students</a></p>
      {profile.role === 'admin' && <p><a href="/dashboard/fees">→ Fees &amp; plans</a></p>}
      {profile.role === 'admin' && <p><a href="/dashboard/students">→ Students &amp; logins</a></p>}
      {profile.role === 'admin' && <p><a href="/dashboard/templates">→ Marksheet templates</a></p>}
      {(profile.role === 'parent' || profile.role === 'student') && (
        <>
          <p><a href="/dashboard/me/attendance">→ Attendance</a></p>
          <p><a href="/dashboard/me/fees">→ Fees</a></p>
          <p><a href="/dashboard/me/marks">→ Marks</a></p>
          <p><a href="/dashboard/notices">→ Notices</a></p>
        </>
      )}
      {profile.role !== 'parent' && profile.role !== 'student' && <p><a href="/dashboard/notices">→ Notices</a></p>}
    </section>
  )
}
