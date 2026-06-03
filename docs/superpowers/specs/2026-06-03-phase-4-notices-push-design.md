# MyClass Online — Phase 4 (Notices + Push) Design Spec

**Date:** 2026-06-03
**Status:** Approved (design phase)
**Builds on:** Phases 0–3, product spec `2026-06-02-myclass-online-design.md`.

## Summary

Phase 4 delivers **institute-wide notices** (announcements posted by admins/teachers, read by all
institute members) and **Web Push** notifications (VAPID + service worker + a Supabase Edge Function)
that fire when a notice is posted. Recipients are the currently-logged-in roles (admins/teachers);
the subscription + send infrastructure is built so Phase 5 parents/students inherit it directly.
Notices reuse the multi-tenant RLS pattern; the push send path runs in a service-role Edge Function.

## Decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Notices posting/scope | Admins **and** teachers post; every notice is **institute-wide** (no batch targeting). All institute members read. |
| Notice edit/delete | The creator or an admin. |
| Read-tracking | **Deferred** (no unread badges in V1; newest-first list). |
| Push subsystem | **Included** — Web Push (VAPID), service-worker handler, `push_subscriptions`, a `send-push` Edge Function. |
| Push trigger | The client **invokes the Edge Function** after posting (`supabase.functions.invoke('send-push', {notice_id})`) — not a DB webhook. |
| Push events (V1) | **New notice only.** Absence / fee-due push deferred to Phase 5 (they target parents, onboarded then). |

## Goals

- Post institute-wide notices (admin/teacher); all members see them newest-first.
- Users opt into Web Push; a new notice pushes to subscribed institute members.
- Multi-tenant isolation on notices and subscriptions, proven by tests.
- Push infra (subscriptions, SW handler, send function) reusable by Phase 5 for parent/student delivery
  and additional events (absence, fee-due).

## Non-Goals (Phase 4)

- Batch-targeted or role-targeted notices (institute-wide only in V1).
- Read receipts / unread counts.
- Absence and fee-due push events (Phase 5, once parents are linked).
- SMS / WhatsApp / email channels (later milestone).
- Scheduled/recurring notices; rich media attachments.
- Parent/student delivery (no portal until Phase 5) — though the infra supports it.

## Data Model

Both tables include `institute_id` (FK → `institutes`, cascade, default `jwt_institute_id()`) and
`created_at` (+ `updated_at` + `set_updated_at` trigger on `notices`).

- **`notices`** — `id`, `institute_id`, `title` (not null), `body` (text), `created_by` (→ profiles,
  null on delete), `created_at`, `updated_at`. Index `notices(institute_id, created_at desc)`.
- **`push_subscriptions`** — `id`, `institute_id`, `profile_id` (→ profiles, cascade),
  `endpoint` (text, **unique**), `keys` (jsonb: `{p256dh, auth}`), `user_agent` (text, nullable),
  `created_at`. Index `push_subscriptions(institute_id)`, `push_subscriptions(profile_id)`.

## RLS Model

Reuses `jwt_institute_id()`, `jwt_role()`.

**`notices`**
- SELECT: `institute_id = jwt_institute_id()` (any member of the institute).
- INSERT: `institute_id = jwt_institute_id()` AND `jwt_role() in ('admin','teacher')` AND
  `created_by = auth.uid()`.
- UPDATE/DELETE: `institute_id = jwt_institute_id()` AND (`created_by = auth.uid()` OR
  `jwt_role() = 'admin'`).

**`push_subscriptions`**
- SELECT/INSERT/UPDATE/DELETE: `institute_id = jwt_institute_id()` AND `profile_id = auth.uid()`
  (a user manages only their own subscriptions). The `send-push` Edge Function reads subscriptions
  with the **service role** (bypasses RLS) to fan out — app users never read others' subscriptions.

**Isolation test gate:** cross-tenant (institute A vs B) on both tables; a user cannot read/modify
another user's push_subscriptions; a non-admin/non-teacher (future parent/student role) cannot post a
notice; the creator/admin edit-delete boundary holds.

## Web Push — client & service worker

- **VAPID keys:** a keypair generated once. Public key exposed as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
  (used by the browser to subscribe); private key stored as the Edge Function secret
  `VAPID_PRIVATE_KEY` (+ a `VAPID_SUBJECT` mailto). Documented in `.env.local.example` and the
  Edge Function env.
- **Service worker (`public/sw.js`):** add a `push` handler (parse the JSON payload →
  `self.registration.showNotification(title, { body, data: { url } })`) and a `notificationclick`
  handler (focus/open the `data.url`). Keep the existing cache logic.
- **Subscribe flow** (`lib/push/subscribe.ts` + an "Enable notifications" client component):
  `Notification.requestPermission()` → `registration.pushManager.subscribe({ userVisibleOnly: true,
  applicationServerKey: urlBase64ToUint8Array(NEXT_PUBLIC_VAPID_PUBLIC_KEY) })` → upsert the
  subscription (`endpoint`, `keys.p256dh`, `keys.auth`) into `push_subscriptions` (on conflict on
  `endpoint` do nothing/update). A pure helper `urlBase64ToUint8Array` is unit-tested.

## Send side — `send-push` Edge Function

- **`supabase/functions/send-push/index.ts`** (Deno). Invoked as
  `supabase.functions.invoke('send-push', { body: { notice_id } })` with the caller's JWT.
- Behavior: create a Supabase client **with the caller's Authorization header** to load the notice
  under RLS — if the caller cannot see the notice (wrong tenant), return 403. Then, with a
  **service-role** client, fetch all `push_subscriptions` for the notice's `institute_id`, and send a
  Web Push to each endpoint (VAPID-signed, payload `{ title, body, url: '/dashboard/notices' }`).
  On a 404/410 response, delete that dead subscription. Return `{ sent, pruned }`.
- Web Push is performed with a Deno-compatible web-push implementation (e.g. the `web-push` approach
  via `npm:web-push` under Deno, or a small VAPID+encryption helper). The **recipient-resolution +
  result-handling logic is factored into a pure module** (`supabase/functions/send-push/recipients.ts`
  or similar) so it can be unit-tested without real crypto/network.
- Config: the function needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (set via `supabase/functions/.env` for local
  `supabase functions serve`).

## UI

- **`/dashboard/notices`** — a post form (title + body; visible to admin/teacher) and a newest-first
  list of the institute's notices (all members). After a successful post, the client calls
  `send-push`. An **"Enable notifications"** button runs the subscribe flow (shown to any logged-in
  user). Linked from the dashboard.
- Server components fetch notices via RLS-scoped queries; posting + subscribing via the browser client;
  push fan-out via the Edge Function.

## Testing

- **pgTAP schema:** `notices` + `push_subscriptions` tables/columns, FK cascades, the
  `push_subscriptions.endpoint` unique, updated_at trigger on notices, `institute_id` defaults.
- **pgTAP RLS isolation (priority):** cross-tenant on both tables; member-can-read-notices;
  admin/teacher-can-post, creator/admin-edit-delete; a user can read/modify only their own
  `push_subscriptions` (not another user's, not cross-tenant).
- **Unit:** `urlBase64ToUint8Array` (VAPID key decode) and the Edge Function's pure
  recipient/result helper (resolve subscriptions → which to send / which to prune given mock responses).
- **Edge Function integration:** invoke `send-push` locally with a subscription whose `endpoint`
  points at a local capture HTTP server; assert it POSTs to that endpoint (fan-out) and prunes an
  endpoint that returns 410. (Verifies wiring without a real browser push service.)
- **E2E:** post a notice as one user → a second logged-in institute member sees it in the list; the
  "Enable notifications" button is present and, where the test browser grants permission, a
  subscription row is created. (Playwright can grant Notification permission via context options.)
- **Out of automated scope (DoD note):** true end-to-end browser push *delivery* (real push service →
  OS notification) is verified **manually**; it is not faked in tests.

## Reuse / Notes

- New tables follow the Phase 0–3 recipe; migrations continue at `0018+`, pgTAP tests at `0016+`.
- The `send-push` function + `push_subscriptions` + SW handlers are the reusable push foundation;
  Phase 5 adds parent/student subscriptions and the absence/fee-due triggers on top.
- This is the project's **first Edge Function** — establishes `supabase/functions/` layout, local
  `functions serve`, and the function-secrets pattern.

## Open Questions / Deferred

- Notice categories/pinning, read receipts — deferred.
- Per-event push preferences (mute) — deferred.
- DB-webhook-based triggering (vs client invoke) — revisit if posting should push even when the
  poster's client is offline.
- Absence/fee-due/portal push — Phase 5.
