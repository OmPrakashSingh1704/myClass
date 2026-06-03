// Supabase Edge Function (Deno). Fans a notice out to its institute's push subscriptions.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const { notice_id } = await req.json()
    if (!notice_id) return json({ error: 'notice_id required' }, 400)

    const url = Deno.env.get('SUPABASE_URL')!
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    // 1) Load the notice AS THE CALLER (RLS): if they can't see it, deny.
    const asCaller = createClient(url, anon, { global: { headers: { Authorization: authHeader } } })
    const { data: notice } = await asCaller
      .from('notices').select('id, institute_id, title, body').eq('id', notice_id).maybeSingle()
    if (!notice) return json({ error: 'forbidden' }, 403)

    // 2) Fan out with the service role, SCOPED to that institute's subscriptions.
    const admin = createClient(url, serviceKey)
    const { data: subs } = await admin
      .from('push_subscriptions').select('id, endpoint, keys').eq('institute_id', notice.institute_id)

    webpush.setVapidDetails(
      Deno.env.get('VAPID_SUBJECT')!,
      Deno.env.get('VAPID_PUBLIC_KEY')!,
      Deno.env.get('VAPID_PRIVATE_KEY')!,
    )
    const payload = JSON.stringify({ title: notice.title, body: notice.body ?? '', url: '/dashboard/notices' })

    let sent = 0
    const prune: string[] = []
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: s.keys as { p256dh: string; auth: string } }, payload,
        )
        sent++
      } catch (e: any) {
        const code = e?.statusCode ?? 0
        if (code === 404 || code === 410) prune.push(s.id)
      }
    }
    if (prune.length) await admin.from('push_subscriptions').delete().in('id', prune)

    return json({ sent, pruned: prune.length })
  } catch (e: any) {
    return json({ error: String(e?.message ?? e) }, 500)
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}
