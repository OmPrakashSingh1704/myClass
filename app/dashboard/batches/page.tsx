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
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Batches</h1>
        <p className="text-sm text-muted-foreground">Manage your coaching batches</p>
      </div>

      <NewBatchForm />

      <ul className="divide-y divide-border rounded-md border">
        {(batches ?? []).map((b) => (
          <li key={b.id}>
            <Link
              href={`/dashboard/batches/${b.id}`}
              className="flex items-center gap-2 px-4 py-3 hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <span className="font-medium">{b.name}</span>
              {b.subject && (
                <span className="text-sm text-muted-foreground">{b.subject}</span>
              )}
              {b.schedule && (
                <span className="text-sm text-muted-foreground">· {b.schedule}</span>
              )}
            </Link>
          </li>
        ))}
        {(batches ?? []).length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-muted-foreground">
            No batches yet. Add one above.
          </li>
        )}
      </ul>
    </section>
  )
}
