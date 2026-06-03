import { redirect } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { TemplateForm } from './template-form'

export default async function TemplatesPage() {
  const profile = await requireProfile()
  if (profile.role !== 'admin') redirect('/dashboard')
  const supabase = await createClient()
  const { data: templates } = await supabase
    .from('marksheet_templates').select('id, name, template_subjects(name, max_marks, pass_marks)').order('created_at')

  return (
    <section>
      <h1>Marksheet templates</h1>
      <TemplateForm />
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(templates ?? []).map((t: any) => (
          <li key={t.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid #eee' }}>
            <strong>{t.name}</strong>: {(t.template_subjects ?? []).map((s: any) => `${s.name} (${s.max_marks}/${s.pass_marks})`).join(', ') || 'no subjects'}
          </li>
        ))}
        {(templates ?? []).length === 0 && <li>No templates yet.</li>}
      </ul>
    </section>
  )
}
