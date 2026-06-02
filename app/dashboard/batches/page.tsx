import Link from 'next/link'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { NewBatchForm } from './new-batch-form'

export default async function BatchesPage() {
  await requireProfile()
  const supabase = await createClient()
  const { data: batches } = await supabase
    .from('batches')
    .select('id, name, subject, schedule')
    .order('created_at', { ascending: false })

  return (
    <section>
      <h1>Batches</h1>
      <NewBatchForm />
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(batches ?? []).map((b) => (
          <li key={b.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid #eee' }}>
            <Link href={`/dashboard/batches/${b.id}`}>
              <strong>{b.name}</strong>{b.subject ? ` · ${b.subject}` : ''}{b.schedule ? ` · ${b.schedule}` : ''}
            </Link>
          </li>
        ))}
        {(batches ?? []).length === 0 && <li>No batches yet. Add one above.</li>}
      </ul>
    </section>
  )
}
