import { createClient } from '@/lib/supabase/client'
import { urlBase64ToUint8Array } from '@/lib/push/vapid'

/** Request permission, subscribe via the SW push manager, and upsert the subscription row. */
export async function enablePush(): Promise<string> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'Push not supported on this browser.'
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  if (!vapid) return 'Push is not configured.'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'Notification permission denied.'

  let sub: PushSubscription
  try {
    const reg = await navigator.serviceWorker.ready
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid),
    })
  } catch (e) {
    const err = e as { name?: string }
    if (err?.name === 'NotAllowedError') return 'Notification permission denied.'
    // AbortError "Registration failed - push service error": the browser could not reach/register
    // with its push service. Common causes: Brave with Google push disabled, or FCM blocked by a
    // network/VPN/firewall, or a non-secure origin (use http://localhost, not a LAN IP).
    return 'Could not register for notifications — your browser’s push service is unavailable. If you use Brave, turn on “Use Google services for push messaging” (brave://settings/privacy) and restart, or try Chrome/Edge.'
  }
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  if (!json.endpoint || !json.keys) return 'Subscription failed.'

  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return 'Not signed in.'
  const { error } = await supabase.from('push_subscriptions').upsert(
    { profile_id: user.id, endpoint: json.endpoint, keys: json.keys, user_agent: navigator.userAgent },
    { onConflict: 'endpoint' },
  )
  if (error) return `Could not save subscription: ${error.message}`
  return 'Notifications enabled.'
}
