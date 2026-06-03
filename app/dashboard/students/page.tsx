import { redirect } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { ProvisionForm } from './provision-form'

export default async function StudentsPage() {
  const profile = await requireProfile()
  if (profile.role !== 'admin') redirect('/dashboard')
  const supabase = await createClient()
  const { data: students } = await supabase
    .from('students').select('id, name, roll_no, profile_id').order('name')

  return (
    <section>
      <h1>Students &amp; logins</h1>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th align="left">Name</th><th align="left">Roll</th><th align="left">Student login?</th><th /></tr></thead>
        <tbody>
          {(students ?? []).map((s) => (
            <tr key={s.id} style={{ borderTop: '1px solid #eee' }}>
              <td>{s.name}</td><td>{s.roll_no}</td><td>{s.profile_id ? 'yes' : '—'}</td>
              <td align="right"><ProvisionForm studentId={s.id} /></td>
            </tr>
          ))}
          {(students ?? []).length === 0 && <tr><td colSpan={4} style={{ color: '#666' }}>No students.</td></tr>}
        </tbody>
      </table>
    </section>
  )
}
