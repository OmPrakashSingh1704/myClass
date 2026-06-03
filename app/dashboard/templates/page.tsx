import { redirect } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { TemplateForm } from './template-form'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'

export default async function TemplatesPage() {
  const profile = await requireProfile()
  if (profile.role !== 'admin') redirect('/dashboard')
  const supabase = await createClient()
  const { data: templates } = await supabase
    .from('marksheet_templates').select('id, name, template_subjects(name, max_marks, pass_marks)').order('created_at')

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Marksheet templates</h1>
        <p className="text-sm text-muted-foreground">Create and manage marksheet templates for your exams.</p>
      </div>
      <TemplateForm />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Template name</TableHead>
            <TableHead>Subjects</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(templates ?? []).map((t: any) => (
            <TableRow key={t.id}>
              <TableCell className="font-medium">{t.name}</TableCell>
              <TableCell className="text-muted-foreground">
                {(t.template_subjects ?? []).map((s: any) => `${s.name} (${s.max_marks}/${s.pass_marks})`).join(', ') || 'no subjects'}
              </TableCell>
            </TableRow>
          ))}
          {(templates ?? []).length === 0 && (
            <TableRow>
              <TableCell colSpan={2} className="text-muted-foreground">No templates yet.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  )
}
