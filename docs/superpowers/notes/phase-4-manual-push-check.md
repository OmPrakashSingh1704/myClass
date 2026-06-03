# Phase 4 — Manual Web Push Verification

True end-to-end browser push **delivery** (real push service → OS notification) cannot be
automated in this harness, so verify it manually with these steps. The automated suite already
covers everything else (see "Automated coverage" below).

## Prerequisites

- Local Supabase stack up (`npx supabase start`).
- `.env.local` has `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
- `supabase/functions/.env` has `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- Serve the Edge Function (in its own terminal):

  ```
  npx supabase functions serve send-push --env-file supabase/functions/.env
  ```

## Steps

1. `npm run dev`, sign in, open `http://localhost:3000/dashboard/notices`.
2. Click **Enable notifications** and accept the browser permission prompt. Confirm the message
   reads "Notifications enabled." and a row exists:
   ```
   docker exec -e PGPASSWORD=postgres supabase_db_myClass psql -U postgres -d postgres \
     -c "select profile_id, left(endpoint, 40) from public.push_subscriptions;"
   ```
3. **Post a notice** (Title + Message → Post notice).
   - Expected: an OS notification appears (title = notice title, body = message).
   - Clicking it focuses/opens `/dashboard/notices`.
   - The `send-push` terminal logs a request; the invoke returns `{ sent: N, pruned: 0 }`.
4. **Prune check:** delete/expire a subscription's endpoint (or let the push service return 410),
   then post again → `send-push` returns `{ pruned: 1 }` and the dead row is removed from
   `push_subscriptions`.

## Notes

- **Single-member institutes:** there is no invite/join flow yet, so an institute has only the
  admin who created it. To test multi-recipient fan-out, either subscribe the same user on a second
  device/browser profile, or seed a second profile + subscription manually (service role / Studio).
  A real invite flow is needed for Phase 5 (parents/students) and multi-member institutes.
- **URL safety:** the service worker only navigates to same-origin relative paths
  (`notificationclick` validates the payload `url`), so a forged push cannot open-redirect.

## Automated coverage (what the test suite DOES verify)

- pgTAP: `notices` + `push_subscriptions` schema and **RLS isolation** (cross-tenant, member-read,
  admin/teacher-post, creator/admin-edit, self-owned subscriptions).
- Vitest: `urlBase64ToUint8Array` (VAPID decode) and `partitionResults` (which endpoints are
  sent vs pruned by status) — the pure logic the `send-push` function applies.
- Edge Function boot: `send-push` loads under Deno (`npm:web-push`) and returns 400 on a missing
  `notice_id` (verified during Task 6).
- Playwright e2e: post a notice → it appears in the list and persists on reload.
