import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { PostForm } from './post-form'
import { EnablePush } from './enable-push'

export default async function NoticesPage() {
  const profile = await requireProfile()
  const supabase = await createClient()
  const { data: notices } = await supabase
    .from('notices').select('id, title, body, created_at').order('created_at', { ascending: false })

  const canPost = profile.role === 'admin' || profile.role === 'teacher'
  return (
    <section>
      <h1>Notices</h1>
      <EnablePush />
      {canPost && <PostForm />}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(notices ?? []).map((n) => (
          <li key={n.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid #eee' }}>
            <strong>{n.title}</strong>
            {n.body && <div style={{ color: '#444' }}>{n.body}</div>}
            <div style={{ color: '#999', fontSize: 12 }}>{new Date(n.created_at).toLocaleString()}</div>
          </li>
        ))}
        {(notices ?? []).length === 0 && <li>No notices yet.</li>}
      </ul>
    </section>
  )
}
