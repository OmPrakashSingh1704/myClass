# Phase 4 — Notices + Push Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Institute-wide notices (admin/teacher post, all members read) plus Web Push — a `send-push` Edge Function fans a new notice out to subscribed institute members — under multi-tenant RLS.

**Architecture:** Two new tables (`notices`, `push_subscriptions`) reuse the Phase 0–3 recipe. Notices RLS: members read, admin/teacher post, creator/admin edit. `push_subscriptions` are self-owned. The browser subscribes via the existing service worker (extended with `push`/`notificationclick` handlers) using a VAPID public key; after posting a notice the client invokes the `send-push` Supabase Edge Function, which loads the notice under the caller's JWT (RLS gate) then fans out to that institute's subscriptions with the service role, pruning dead endpoints.

**Tech Stack:** Supabase Postgres + RLS, pgTAP, Supabase Edge Functions (Deno) + `npm:web-push`, Next.js 16 App Router + TS, `@supabase/ssr`, Vitest, Playwright.

> **Known product gap (flagged):** there is no invite/join flow — `create_institute` makes the signing-up user the sole admin of a *new* institute, so an institute has exactly one member today. Cross-member notice visibility is therefore proven at the pgTAP RLS layer; the e2e is single-user (post → appears). A real invite flow is needed for Phase 5 (parents/students) and to make multi-member institutes usable.

---

## File Structure

```
supabase/migrations/
  0018_notices_push_schema.sql   notices + push_subscriptions
  0019_notices_push_rls.sql      RLS for both tables
supabase/tests/
  0016_notices_push_schema.test.sql
  0017_notices_push_rls.test.sql
supabase/functions/
  send-push/index.ts             Edge Function (Deno + npm:web-push)
  .env.example                   documents VAPID + service-role vars
lib/push/
  vapid.ts                       urlBase64ToUint8Array (pure, unit-tested)
  results.ts                     partitionResults (pure, unit-tested; mirrors fn logic)
  subscribe.ts                   browser subscribe + upsert
public/sw.js                     (modify) add push + notificationclick handlers
app/dashboard/
  page.tsx                       (modify) link to /dashboard/notices
  notices/page.tsx               server: list notices
  notices/post-form.tsx          client: post notice + invoke send-push
  notices/enable-push.tsx        client: Enable notifications button
.env.local.example               (modify) add NEXT_PUBLIC_VAPID_PUBLIC_KEY
tests/unit/push.test.ts          vapid + results helpers
tests/e2e/notices.spec.ts        post notice -> appears in list
```

---

## Task 1: Notices + push_subscriptions schema + pgTAP test

**Files:**
- Create: `supabase/migrations/0018_notices_push_schema.sql`
- Test: `supabase/tests/0016_notices_push_schema.test.sql`

- [ ] **Step 1: Write the failing schema test**

`supabase/tests/0016_notices_push_schema.test.sql`:
```sql
begin;
select plan(10);

select has_table('public', 'notices', 'notices exists');
select has_table('public', 'push_subscriptions', 'push_subscriptions exists');
select col_is_fk('public', 'notices', 'created_by', 'notices.created_by FK');
select col_is_fk('public', 'push_subscriptions', 'profile_id', 'push_subscriptions.profile_id FK');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='push_subscriptions'
     and indexdef ilike '%unique%endpoint%'),
  1, 'unique(endpoint) on push_subscriptions');
select is((select confdeltype::text from pg_constraint where conname='push_subscriptions_profile_id_fkey'), 'c',
  'push_subscriptions.profile_id ON DELETE CASCADE');
select has_column('public', 'push_subscriptions', 'keys', 'push_subscriptions.keys (jsonb)');
select has_trigger('public', 'notices', 'notices_set_updated_at', 'notices updated_at trigger');
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='notices' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'notices.institute_id defaults to jwt_institute_id()');
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='push_subscriptions' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'push_subscriptions.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — tables don't exist.

- [ ] **Step 3: Write the schema migration**

`supabase/migrations/0018_notices_push_schema.sql`:
```sql
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  title text not null,
  body text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notices_institute_created_idx on public.notices(institute_id, created_at desc);
create trigger notices_set_updated_at before update on public.notices
  for each row execute function public.set_updated_at();

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_institute_idx on public.push_subscriptions(institute_id);
create index push_subscriptions_profile_idx on public.push_subscriptions(profile_id);
```

- [ ] **Step 4: Apply and run**

Run: `npm run db:reset; npm run test:db`
Expected: PASS — this file 10/10 + all prior suites green. (Adjust an `indexdef` predicate only if formatting differs; set `plan()` to the real count if off.)

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0018_notices_push_schema.sql supabase/tests/0016_notices_push_schema.test.sql
git commit -m "feat(db): notices + push_subscriptions schema"
```

---

## Task 2: Notices + push_subscriptions RLS + isolation tests

**Files:**
- Create: `supabase/migrations/0019_notices_push_rls.sql`
- Test: `supabase/tests/0017_notices_push_rls.test.sql`

- [ ] **Step 1: Write the failing isolation test**

`supabase/tests/0017_notices_push_rls.test.sql`:
```sql
begin;
select plan(10);

insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'Inst A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Inst B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000aa01', 'adminA@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  ('b0000000-0000-0000-0000-00000000bb01', 'adminB@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-00000000aa01', 'a0000000-0000-0000-0000-0000000000a1', 'admin'),
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('b0000000-0000-0000-0000-00000000bb01', 'b0000000-0000-0000-0000-0000000000b1', 'admin');
-- A notice in institute A authored by the admin
insert into public.notices (id, institute_id, title, created_by) values
  ('00000000-0000-0000-0000-0000000000n1', 'a0000000-0000-0000-0000-0000000000a1', 'Hello A', 'a0000000-0000-0000-0000-00000000aa01');
-- A push subscription owned by T1
insert into public.push_subscriptions (id, institute_id, profile_id, endpoint, keys) values
  ('00000000-0000-0000-0000-0000000000p1', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000e1', 'https://push/ep-t1', '{"p256dh":"x","auth":"y"}');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

-- Teacher T1 (a member) can read the institute notice
select pg_temp.act('a0000000-0000-0000-0000-0000000000e1','a0000000-0000-0000-0000-0000000000a1','teacher');
select is((select count(*)::int from public.notices), 1, 'member reads institute notice');
-- T1 (teacher) can post a notice (created_by must be self)
select lives_ok(
  $i$ insert into public.notices (title, created_by)
      values ('From T1', 'a0000000-0000-0000-0000-0000000000e1') $i$,
  'teacher can post a notice');
-- T1 cannot post as someone else (created_by mismatch)
select throws_ok(
  $i$ insert into public.notices (title, created_by)
      values ('Spoof', 'a0000000-0000-0000-0000-00000000aa01') $i$,
  '42501', null, 'cannot post a notice as another user');
-- T1 cannot edit the admin's notice (not creator, not admin)
select is(
  (with u as (update public.notices set title='hax' where id='00000000-0000-0000-0000-0000000000n1' returning 1)
   select count(*)::int from u), 0, 'teacher cannot edit admin notice');
-- T1 sees only their own push subscription; can insert their own
select is((select count(*)::int from public.push_subscriptions), 1, 'T1 sees own subscription');
select lives_ok(
  $i$ insert into public.push_subscriptions (profile_id, endpoint, keys)
      values ('a0000000-0000-0000-0000-0000000000e1', 'https://push/ep-t1b', '{"p256dh":"a","auth":"b"}') $i$,
  'T1 can add own subscription');
-- T1 cannot insert a subscription for another user
select throws_ok(
  $i$ insert into public.push_subscriptions (profile_id, endpoint, keys)
      values ('a0000000-0000-0000-0000-00000000aa01', 'https://push/ep-spoof', '{}') $i$,
  '42501', null, 'cannot add a subscription for another user');

-- Admin B (other tenant) sees no A data
select pg_temp.act('b0000000-0000-0000-0000-00000000bb01','b0000000-0000-0000-0000-0000000000b1','admin');
select is((select count(*)::int from public.notices), 0, 'Admin B sees no A notices');
select is((select count(*)::int from public.push_subscriptions), 0, 'Admin B sees no A subscriptions');

-- Admin A can edit/delete any notice in the institute
select pg_temp.act('a0000000-0000-0000-0000-00000000aa01','a0000000-0000-0000-0000-0000000000a1','admin');
select is(
  (with u as (update public.notices set title='edited' where id='00000000-0000-0000-0000-0000000000n1' returning 1)
   select count(*)::int from u), 1, 'admin can edit any institute notice');

select * from finish();
rollback;
```
NOTE: the data-modifying-CTE-in-subquery (`with u as (update ... returning 1) select count(*) from u`) is rejected by Postgres. Extract those two update checks into `pg_temp` helper functions (SECURITY INVOKER) as in `supabase/tests/0006_roster_rls.test.sql`. Keep the assertion intent (0 rows for the denied teacher edit, 1 row for the admin edit). Set `plan()` to the actual assertion count.

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — RLS not enabled.

- [ ] **Step 3: Write the RLS migration**

`supabase/migrations/0019_notices_push_rls.sql`:
```sql
-- NOTICES: members read; admin/teacher post (as self); creator or admin edit/delete.
alter table public.notices enable row level security;
create policy notices_select on public.notices for select
  using (institute_id = public.jwt_institute_id());
create policy notices_insert on public.notices for insert
  with check (institute_id = public.jwt_institute_id()
              and public.jwt_role() in ('admin','teacher')
              and created_by = auth.uid());
create policy notices_update on public.notices for update
  using (institute_id = public.jwt_institute_id()
         and (created_by = auth.uid() or public.jwt_role() = 'admin'))
  with check (institute_id = public.jwt_institute_id());
create policy notices_delete on public.notices for delete
  using (institute_id = public.jwt_institute_id()
         and (created_by = auth.uid() or public.jwt_role() = 'admin'));

-- PUSH_SUBSCRIPTIONS: a user manages only their own.
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_select on public.push_subscriptions for select
  using (institute_id = public.jwt_institute_id() and profile_id = auth.uid());
create policy push_subscriptions_insert on public.push_subscriptions for insert
  with check (institute_id = public.jwt_institute_id() and profile_id = auth.uid());
create policy push_subscriptions_update on public.push_subscriptions for update
  using (institute_id = public.jwt_institute_id() and profile_id = auth.uid())
  with check (institute_id = public.jwt_institute_id() and profile_id = auth.uid());
create policy push_subscriptions_delete on public.push_subscriptions for delete
  using (institute_id = public.jwt_institute_id() and profile_id = auth.uid());
```

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run db:reset; npm run test:db`
Expected: PASS — this file's assertions + all prior suites green.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0019_notices_push_rls.sql supabase/tests/0017_notices_push_rls.test.sql
git commit -m "feat(db): notices + push_subscriptions RLS + isolation tests"
```

---

## Task 3: Push helpers (TDD) — VAPID decode + result partitioning

**Files:**
- Create: `lib/push/vapid.ts`, `lib/push/results.ts`
- Test: `tests/unit/push.test.ts`

- [ ] **Step 1: Write the failing unit test**

`tests/unit/push.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { urlBase64ToUint8Array } from '@/lib/push/vapid'
import { partitionResults } from '@/lib/push/results'

describe('urlBase64ToUint8Array', () => {
  it('decodes a url-safe base64 VAPID key to bytes', () => {
    // "AQID" base64 -> [1,2,3]; url-safe + padding handled
    const out = urlBase64ToUint8Array('AQID')
    expect(Array.from(out)).toEqual([1, 2, 3])
  })
  it('handles url-safe chars (- _) and missing padding', () => {
    // bytes [251, 255] -> standard "+/8=" -> url-safe "-_8"
    const out = urlBase64ToUint8Array('-_8')
    expect(Array.from(out)).toEqual([251, 255])
  })
})

describe('partitionResults', () => {
  it('splits endpoints into sent vs prune by status', () => {
    const r = partitionResults([
      { id: 's1', status: 201 },
      { id: 's2', status: 404 },
      { id: 's3', status: 410 },
      { id: 's4', status: 500 },
    ])
    expect(r.sent).toEqual(['s1', 's4'])     // 2xx and other non-dead count as attempted/sent
    expect(r.prune).toEqual(['s2', 's3'])    // 404/410 are dead -> prune
  })
})
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:unit`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement the helpers**

`lib/push/vapid.ts`:
```ts
/** Decode a URL-safe base64 VAPID key into bytes (for PushManager.subscribe). Pure. */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}
```

`lib/push/results.ts`:
```ts
export type SendResult = { id: string; status: number }

/** Given per-subscription send statuses, decide which to keep (sent) vs delete (dead: 404/410). Pure.
 *  Mirrors the logic the send-push Edge Function applies after fanning out. */
export function partitionResults(results: SendResult[]): { sent: string[]; prune: string[] } {
  const sent: string[] = []
  const prune: string[] = []
  for (const r of results) {
    if (r.status === 404 || r.status === 410) prune.push(r.id)
    else sent.push(r.id)
  }
  return { sent, prune }
}
```

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run test:unit`
Expected: PASS — all unit tests.

- [ ] **Step 5: Commit**

```bash
git add lib/push/vapid.ts lib/push/results.ts tests/unit/push.test.ts
git commit -m "feat: push helpers (VAPID decode, result partitioning) unit-tested"
```

---

## Task 4: VAPID keys + service worker push handlers

**Files:**
- Modify: `public/sw.js`, `.env.local.example`, `.env.local` (gitignored)
- Create: `supabase/functions/.env` (gitignored), `supabase/functions/.env.example`

- [ ] **Step 1: Generate a VAPID keypair**

Run: `npx --yes web-push generate-vapid-keys --json`
Expected: prints `{ "publicKey": "...", "privateKey": "..." }`. Capture both.

- [ ] **Step 2: Wire env**

Append to `.env.local` (gitignored): `NEXT_PUBLIC_VAPID_PUBLIC_KEY=<publicKey>`.
Append to `.env.local.example`:
```
# Web Push (generate with: npx web-push generate-vapid-keys --json)
NEXT_PUBLIC_VAPID_PUBLIC_KEY=replace-with-vapid-public-key
```
Create `supabase/functions/.env` (gitignored) with:
```
VAPID_PUBLIC_KEY=<publicKey>
VAPID_PRIVATE_KEY=<privateKey>
VAPID_SUBJECT=mailto:admin@example.com
```
Create `supabase/functions/.env.example` documenting the same keys with placeholders. Ensure
`supabase/functions/.env` is gitignored (add `supabase/functions/.env` to `.gitignore` if not covered
by the existing `.env*.local` / `.env` patterns — it is NOT, so add `supabase/functions/.env`).

- [ ] **Step 3: Extend the service worker** — add to `public/sw.js` (keep the existing cache logic):
```js
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = {} }
  const title = data.title || 'MyClass Online'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      data: { url: data.url || '/dashboard/notices' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  let url = (event.notification.data && event.notification.data.url) || '/dashboard/notices'
  // Only allow same-origin relative paths (reject "//host", absolute, or javascript: URLs)
  // to prevent open-redirect/XSS from a forged push payload.
  if (!/^\/(?!\/)/.test(url)) url = '/dashboard/notices'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus() } }
      return self.clients.openWindow(url)
    }),
  )
})
```

- [ ] **Step 4: Verify build + gitignore**

Run: `npm run build` (expect success). Confirm `git status` does NOT show `supabase/functions/.env` or `.env.local`.

- [ ] **Step 5: Commit** (env example + sw + gitignore only — NOT the secret .env files)

```bash
git add public/sw.js .env.local.example supabase/functions/.env.example .gitignore
git commit -m "feat: VAPID env + service worker push/notificationclick handlers"
```

---

## Task 5: Subscribe flow + Enable-notifications component

**Files:**
- Create: `lib/push/subscribe.ts`, `app/dashboard/notices/enable-push.tsx`

- [ ] **Step 1: Subscribe helper**

`lib/push/subscribe.ts` (`institute_id` defaults to `jwt_institute_id()`; `profile_id` must equal
`auth.uid()` per RLS, so set it explicitly from the session):
```ts
import { createClient } from '@/lib/supabase/client'
import { urlBase64ToUint8Array } from '@/lib/push/vapid'

/** Request permission, subscribe via the SW push manager, and upsert the subscription row.
 *  Returns a status string for the UI. */
export async function enablePush(): Promise<string> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'Push not supported on this browser.'
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  if (!vapid) return 'Push is not configured.'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'Notification permission denied.'

  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapid),
  })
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
```

- [ ] **Step 2: Enable-notifications client component**

`app/dashboard/notices/enable-push.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { enablePush } from '@/lib/push/subscribe'

export function EnablePush() {
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <p>
      <button onClick={async () => { setBusy(true); setMsg(await enablePush()); setBusy(false) }} disabled={busy}>
        {busy ? 'Enabling…' : 'Enable notifications'}
      </button>{' '}
      {msg && <span style={{ color: '#555' }}>{msg}</span>}
    </p>
  )
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add lib/push/subscribe.ts app/dashboard/notices/enable-push.tsx
git commit -m "feat: web push subscribe flow + enable-notifications button"
```

---

## Task 6: `send-push` Edge Function

**Files:**
- Create: `supabase/functions/send-push/index.ts`

- [ ] **Step 1: Write the function**

`supabase/functions/send-push/index.ts`:
```ts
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

    // 2) Fan out with the service role over that institute's subscriptions.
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
```

- [ ] **Step 2: Serve locally and smoke-check it boots**

Run (in a background terminal): `npx supabase functions serve send-push --env-file supabase/functions/.env --no-verify-jwt`
Then in another shell, POST without a notice to confirm the 400 path:
```bash
curl -s -X POST http://127.0.0.1:54321/functions/v1/send-push -H "Content-Type: application/json" -d '{}'
```
Expected: `{"error":"notice_id required"}` (HTTP 400). This confirms the function loads (npm:web-push + jsr supabase import resolve under Deno). If `npm:web-push` fails to resolve/run under the edge runtime, fall back to `npm:web-push@3.6.6` or report BLOCKED with the exact Deno error — do NOT silently stub the send.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/send-push/index.ts
git commit -m "feat: send-push Edge Function (RLS-gated load + service-role fan-out + prune)"
```

---

## Task 7: Notices UI (post + list) + push trigger

**Files:**
- Create: `app/dashboard/notices/page.tsx`, `app/dashboard/notices/post-form.tsx`
- Modify: `app/dashboard/page.tsx`

- [ ] **Step 1: Post form (client) — insert notice, then invoke send-push**

`app/dashboard/notices/post-form.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function PostForm() {
  const router = useRouter()
  const supabase = createClient()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setError('Not signed in.'); setBusy(false); return }
    const { data, error } = await supabase
      .from('notices').insert({ title, body: body || null, created_by: user.id }).select('id').single()
    if (error) { setError(error.message); setBusy(false); return }
    // Fire-and-forget push fan-out; ignore push errors (notice already saved).
    try { await supabase.functions.invoke('send-push', { body: { notice_id: data.id } }) } catch { /* noop */ }
    setTitle(''); setBody(''); setBusy(false); router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 520, margin: '1rem 0' }}>
      <input required placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea placeholder="Message" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
      <div><button type="submit" disabled={busy}>{busy ? 'Posting…' : 'Post notice'}</button></div>
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </form>
  )
}
```

- [ ] **Step 2: Notices server page**

`app/dashboard/notices/page.tsx`:
```tsx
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
```

- [ ] **Step 3: Link from dashboard**

In `app/dashboard/page.tsx`, add (visible to everyone) after the existing links:
```tsx
      <p><a href="/dashboard/notices">→ Notices</a></p>
```

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: success.

- [ ] **Step 5: Commit**

```bash
git add app/dashboard/notices/page.tsx app/dashboard/notices/post-form.tsx app/dashboard/page.tsx
git commit -m "feat: notices page (post + list) + push trigger on post"
```

---

## Task 8: E2E — post a notice → it appears

**Files:**
- Create: `tests/e2e/notices.spec.ts`

- [ ] **Step 1: Write the e2e test**

Single-user (no invite flow exists): an admin posts a notice and sees it in the list (persists on reload). Cross-member read is covered by the pgTAP RLS test. The `send-push` invoke is fire-and-forget — if the function isn't served during the test, the catch swallows it and the notice still posts; the test does not assert push delivery.

`tests/e2e/notices.spec.ts`:
```ts
import { test, expect } from '@playwright/test'

const MAILPIT = 'http://127.0.0.1:54324'
async function latestOtp(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const list = await fetch(`${MAILPIT}/api/v1/messages?limit=50`).then((r) => r.json())
    const msg = (list.messages ?? []).find((m: any) =>
      (m.To ?? []).some((t: any) => t.Address?.toLowerCase() === email.toLowerCase()))
    if (msg) {
      const full = await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`).then((r) => r.json())
      const m = `${full.Text ?? ''} ${full.HTML ?? ''}`.match(/\b(\d{6})\b/)
      if (m) return m[1]
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('OTP not found')
}

test('admin posts a notice and it appears in the list', async ({ page }) => {
  test.setTimeout(90_000)
  const email = `notice_${Date.now()}@test.dev`
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByPlaceholder('6-digit code').fill(await latestOtp(email))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Notices E2E')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  await page.goto('/dashboard/notices')
  await page.getByPlaceholder('Title').fill('Holiday tomorrow')
  await page.getByPlaceholder('Message').fill('No classes on Friday.')
  await page.getByRole('button', { name: 'Post notice' }).click()
  await expect(page.getByText('Holiday tomorrow')).toBeVisible({ timeout: 10000 })
  await expect(page.getByText('No classes on Friday.')).toBeVisible()

  // Persists on reload
  await page.reload()
  await expect(page.getByText('Holiday tomorrow')).toBeVisible({ timeout: 10000 })
})
```

- [ ] **Step 2: Run the e2e**

Run: `npm run test:e2e`
Expected: PASS — all specs (onboarding + roster + attendance + fees + notices). The post-form click may race hydration; if so use the click-and-verify retry pattern from `attendance.spec.ts`. The `send-push` invoke failing (function not served) is caught and does not fail the post.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/notices.spec.ts
git commit -m "test(e2e): post a notice and see it listed"
```

---

## Task 9: Manual push verification + DoD doc

**Files:**
- Create: `docs/superpowers/notes/phase-4-manual-push-check.md`

- [ ] **Step 1: Document the manual push verification**

Because true browser push delivery cannot be automated locally, record the manual steps so anyone can verify it. `docs/superpowers/notes/phase-4-manual-push-check.md`:
```markdown
# Phase 4 — Manual Web Push Verification

Prereq: local stack up; `NEXT_PUBLIC_VAPID_PUBLIC_KEY` in `.env.local`; `supabase/functions/.env`
has VAPID_* + service role. Serve the function:

    npx supabase functions serve send-push --env-file supabase/functions/.env

1. `npm run dev`, sign in, open `/dashboard/notices`.
2. Click **Enable notifications**, accept the browser permission prompt. Confirm a row appears:
   `select endpoint from push_subscriptions;` (via Studio / psql).
3. In a SECOND browser profile, sign in as a member of the SAME institute (note: requires a second
   member — until an invite flow exists, test with the same user in another device/profile, or seed a
   second profile + subscription manually).
4. Post a notice. Expected: an OS notification appears for the subscribed browser; clicking it focuses
   `/dashboard/notices`.
5. Kill a subscription's endpoint (or let it 410) and post again → the dead row is pruned
   (`send-push` returns `{ pruned: 1 }`).

Automated coverage: notices + push_subscriptions RLS (pgTAP), VAPID/result helpers (vitest),
notices post→list (e2e). The function's fan-out/prune wiring is exercised by `partitionResults`
unit tests + this manual check.
```

- [ ] **Step 2: Commit**

```bash
git add docs/superpowers/notes/phase-4-manual-push-check.md
git commit -m "docs: phase 4 manual web push verification steps"
```

---

## Definition of Done (Phase 4)

- [ ] `npm run test:db` green: notices + push_subscriptions schema, **cross-tenant + member-read + post/edit-boundary RLS isolation**, self-owned subscriptions — on top of Phase 0–3 suites.
- [ ] `npm run test:unit` green (incl. `urlBase64ToUint8Array` + `partitionResults`).
- [ ] `npm run test:e2e` passes: admin posts a notice → it appears and persists.
- [ ] `npm run build` succeeds; the service worker includes `push`/`notificationclick`; the
  `send-push` function boots under `functions serve` (400 on missing notice_id).
- [ ] Notices: members read; admin/teacher post; creator/admin edit; institute-wide; no cross-tenant
  leakage. Subscriptions are self-owned.
- [ ] **Manual** (documented, not automated): enable notifications → post a notice → OS push received;
  dead endpoints pruned. (True browser push delivery is verified manually by design.)

## Notes / Reuse

- New tables follow the Phase 0–3 recipe; migrations `0018-0019`, pgTAP tests `0016-0017`.
- First Edge Function — establishes `supabase/functions/` + local `functions serve` + function secrets.
  Phase 5 adds parent/student subscriptions and absence/fee-due triggers reusing `send-push`.
- `partitionResults` (lib) and the function's inline prune logic are intentionally the same small
  algorithm; the lib version is the unit-tested source of truth.
- **Product gap to address soon:** no invite/join flow — institutes are single-member. Needed for
  multi-member notices and for Phase 5 parent/student onboarding.
- Carryover follow-ups: wire `test:e2e` into CI, `next lint`, SW cache strategy, `middleware.ts →
  proxy.ts`, `xlsx` advisory, cross-tenant FK same-tenant checks.
- **Phase 5 carry-items (from final review):**
  - **Invite/join flow** — the critical unlock: institutes are single-member today, which blocks
    multi-recipient push fan-out and a real two-user notices e2e. Needed for parents/students.
  - **Generalize `send-push`** — it's currently hardwired to `notices` + a fixed
    `url:'/dashboard/notices'`. Absence/fee-due events (Phase 5) need a generalized payload/event
    param or a second function.
  - **Shared-device re-subscribe** — a different user re-subscribing the same endpoint hits an RLS
    error instead of re-homing (parent+student on one phone). Use delete-by-endpoint-then-insert or
    a service-side re-home.
- **Minor, deferred (final review):** `partitionResults` (lib) is an intentional mirror of the
  function's inline prune logic (Deno can't import `@/lib`); its 500-as-"sent" label is cosmetic
  (the 404/410 prune set is what matters). `notices_update` WITH CHECK re-validates only
  `institute_id`, so a creator/admin can rewrite `created_by` within their own tenant — intra-tenant
  authorship nit, not an isolation issue.
```
