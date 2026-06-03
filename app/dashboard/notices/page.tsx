import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { PostForm } from './post-form'
import { EnablePush } from './enable-push'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'

export default async function NoticesPage() {
  const profile = await requireProfile()
  const supabase = await createClient()
  const { data: notices } = await supabase
    .from('notices').select('id, title, body, created_at').order('created_at', { ascending: false })

  const canPost = profile.role === 'admin' || profile.role === 'teacher'
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Notices</h1>
        <p className="text-sm text-muted-foreground">Announcements and updates for all students.</p>
      </div>
      <EnablePush />
      {canPost && <PostForm />}
      <div className="space-y-3">
        {(notices ?? []).map((n) => (
          <Card key={n.id}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{n.title}</CardTitle>
              <CardDescription>{new Date(n.created_at).toLocaleString()}</CardDescription>
            </CardHeader>
            {n.body && (
              <CardContent>
                <p className="text-sm text-foreground">{n.body}</p>
              </CardContent>
            )}
          </Card>
        ))}
        {(notices ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground">No notices yet.</p>
        )}
      </div>
    </section>
  )
}
