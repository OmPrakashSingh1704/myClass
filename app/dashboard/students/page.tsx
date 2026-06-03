import { redirect } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { ProvisionForm } from './provision-form'
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from '@/components/ui/table'

export default async function StudentsPage() {
  const profile = await requireProfile()
  if (profile.role !== 'admin') redirect('/dashboard')
  const supabase = await createClient()
  const { data: students } = await supabase
    .from('students').select('id, name, roll_no, profile_id').order('name')

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Students &amp; logins</h1>
        <p className="text-sm text-muted-foreground">Manage student records and provision portal access.</p>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Roll</TableHead>
            <TableHead>Student login?</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {(students ?? []).map((s) => (
            <TableRow key={s.id}>
              <TableCell>{s.name}</TableCell>
              <TableCell>{s.roll_no}</TableCell>
              <TableCell>{s.profile_id ? 'yes' : '—'}</TableCell>
              <TableCell className="text-right">
                <ProvisionForm studentId={s.id} />
              </TableCell>
            </TableRow>
          ))}
          {(students ?? []).length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-muted-foreground">No students.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  )
}
