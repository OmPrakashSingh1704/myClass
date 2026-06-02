# Phase 0 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the MyClass Online foundation — a Next.js PWA wired to Supabase, with the `institutes` + `profiles` schema, database-enforced multi-tenant RLS, JWT role/tenant claims, OTP auth, institute onboarding, and a role-aware dashboard shell.

**Architecture:** Next.js App Router front end talks to Supabase (Postgres + Auth) via authenticated clients. Tenant isolation is enforced in Postgres by Row-Level Security keyed on JWT claims (`institute_id`, `role`) injected by a Supabase custom-access-token hook. Phase 0 establishes the *pattern* (tenant root + profiles + RLS + claims) that every later phase replicates for its own tables.

**Tech Stack:** Next.js 15 (App Router, TypeScript), `@supabase/ssr` + `@supabase/supabase-js`, Supabase CLI (local Postgres), pgTAP for SQL/RLS tests, Vitest for unit tests, Playwright for e2e, `next-pwa` for the service worker/manifest.

---

## File Structure

```
package.json                          npm scripts, deps
next.config.mjs                       Next + PWA (next-pwa) config
tsconfig.json                         strict TS
.env.local.example                    documented env vars
.gitignore                            node, next, supabase, env
app/
  layout.tsx                          root layout, manifest link
  page.tsx                            entry redirect (-> /login or /dashboard)
  (auth)/login/page.tsx               phone/email OTP request + verify
  onboarding/page.tsx                 create institute (admin first-run)
  dashboard/layout.tsx                role-aware shell (server-guarded)
  dashboard/page.tsx                  role landing
lib/
  supabase/client.ts                  browser client (anon, RLS-scoped)
  supabase/server.ts                  server client (cookies, RLS-scoped)
  supabase/admin.ts                   service-role client (server-only, bypasses RLS)
  auth.ts                             getSessionProfile(), requireRole()
public/
  manifest.webmanifest                PWA manifest
  icons/                              192/512 PNG icons
supabase/
  config.toml                         local stack + custom access token hook
  migrations/
    0001_init_schema.sql              institutes, profiles, helper fns
    0002_rls_policies.sql             RLS enable + policies
    0003_access_token_hook.sql        JWT claims hook function
  tests/
    0001_schema.test.sql              pgTAP: tables/columns/constraints exist
    0002_rls_isolation.test.sql       pgTAP: cross-tenant + role isolation
tests/
  unit/auth.test.ts                   requireRole() logic
  e2e/onboarding.spec.ts              signup -> create institute -> dashboard
.github/workflows/ci.yml              supabase db test + vitest + build
```

Each file has one responsibility; SQL concerns live in `supabase/`, data-access wiring in `lib/supabase/`, route UI in `app/`.

---

## Task 1: Project scaffold + tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.mjs`, `.gitignore`, `.env.local.example`, `app/layout.tsx`, `app/page.tsx`

- [ ] **Step 1: Scaffold Next.js with TypeScript**

Run:
```bash
npx create-next-app@latest . --ts --app --eslint --src-dir=false --import-alias "@/*" --no-tailwind --use-npm --yes
```
Expected: project files created in current directory.

- [ ] **Step 2: Add project dependencies**

Run:
```bash
npm install @supabase/supabase-js @supabase/ssr
npm install -D supabase vitest @vitejs/plugin-react @playwright/test
npm install next-pwa
```
Expected: deps added to `package.json`, no errors.

- [ ] **Step 3: Add scripts to `package.json`**

Add to the `"scripts"` block:
```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "test:unit": "vitest run",
    "test:db": "supabase test db",
    "test:e2e": "playwright test",
    "db:start": "supabase start",
    "db:reset": "supabase db reset"
  }
}
```

- [ ] **Step 4: Create `.env.local.example`**

```bash
# Supabase (from `supabase start` output, or your project settings)
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=replace-with-anon-key
# Server-only. NEVER expose to the browser. Used by lib/supabase/admin.ts.
SUPABASE_SERVICE_ROLE_KEY=replace-with-service-role-key
```

- [ ] **Step 5: Ensure `.gitignore` covers secrets and local stack**

Confirm these lines exist in `.gitignore` (append any missing):
```
.env*.local
.next/
node_modules/
supabase/.branches
supabase/.temp
```

- [ ] **Step 6: Verify the app builds**

Run: `npm run build`
Expected: build succeeds (default Next starter compiles).

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js app + tooling"
```

---

## Task 2: Initialize local Supabase stack

**Files:**
- Create: `supabase/config.toml` (generated), local stack

- [ ] **Step 1: Initialize Supabase project files**

Run: `npx supabase init`
Expected: `supabase/config.toml` and `supabase/` folders created.

- [ ] **Step 2: Start the local stack**

Run: `npx supabase start`
Expected: prints API URL, anon key, and service_role key. Postgres now runs locally.

- [ ] **Step 3: Copy credentials into `.env.local`**

Create `.env.local` (gitignored) by copying `.env.local.example` and pasting the `anon key` and `service_role key` from Step 2's output.

- [ ] **Step 4: Verify connectivity**

Run: `npx supabase status`
Expected: all services show as running (DB, API, Auth, Storage).

- [ ] **Step 5: Commit**

```bash
git add supabase/config.toml supabase/.gitignore
git commit -m "chore: initialize local Supabase stack"
```

---

## Task 3: Core schema — `institutes` + `profiles` (test-first)

**Files:**
- Create: `supabase/migrations/0001_init_schema.sql`
- Test: `supabase/tests/0001_schema.test.sql`

- [ ] **Step 1: Write the failing pgTAP schema test**

`supabase/tests/0001_schema.test.sql`:
```sql
begin;
select plan(13);

select has_table('public', 'institutes', 'institutes table exists');
select has_table('public', 'profiles', 'profiles table exists');

select has_column('public', 'profiles', 'institute_id', 'profiles.institute_id exists');
select has_column('public', 'profiles', 'role', 'profiles.role exists');

select col_is_fk('public', 'profiles', 'institute_id', 'profiles.institute_id is a FK');
select col_is_fk('public', 'profiles', 'id', 'profiles.id references auth.users');

-- profiles.institute_id FK must cascade so tenant deletion cleans up profiles
select is(
  (select confdeltype::text from pg_constraint where conname = 'profiles_institute_id_fkey'),
  'c', 'profiles.institute_id is ON DELETE CASCADE');

-- claim helpers exist with the right return types
select has_function('public', 'jwt_institute_id', 'helper jwt_institute_id() exists');
select function_returns('public', 'jwt_institute_id', 'uuid', 'jwt_institute_id() returns uuid');
select has_function('public', 'jwt_role', 'helper jwt_role() exists');
select function_returns('public', 'jwt_role', 'text', 'jwt_role() returns text');

-- updated_at maintenance triggers are wired
select has_trigger('public', 'institutes', 'institutes_set_updated_at',
  'institutes has updated_at trigger');
select has_trigger('public', 'profiles', 'profiles_set_updated_at',
  'profiles has updated_at trigger');

select * from finish();
rollback;
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — tables/functions do not exist yet.

- [ ] **Step 3: Write the schema migration**

`supabase/migrations/0001_init_schema.sql`:
```sql
-- Enums
create type public.user_role as enum ('admin', 'teacher', 'parent', 'student');

-- Tenant root
create table public.institutes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan text not null default 'free',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One profile per auth user; carries tenant + role
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  institute_id uuid not null references public.institutes (id) on delete cascade,
  role public.user_role not null,
  full_name text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_institute_id_idx on public.profiles (institute_id);

-- Claim helpers used by RLS policies and the app.
-- search_path is pinned to '' (schema-injection hardening for functions used in RLS);
-- auth.jwt() is fully schema-qualified so it still resolves. jwt_institute_id() is
-- plpgsql so a malformed (non-uuid) claim returns NULL instead of erroring inside a policy.
create or replace function public.jwt_institute_id()
returns uuid language plpgsql stable
set search_path = '' as $$
begin
  return nullif(auth.jwt() ->> 'institute_id', '')::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

-- Named jwt_role() (NOT current_role_name) to avoid confusion with the Postgres
-- built-in current_role, and to match the jwt_ prefix of its sibling.
create or replace function public.jwt_role()
returns text language sql stable
set search_path = '' as $$
  select auth.jwt() ->> 'user_role'
$$;

-- Shared updated_at maintenance: timestamps default to now() on insert but must be
-- refreshed on update. Reused by every table with an updated_at column.
create or replace function public.set_updated_at()
returns trigger language plpgsql
set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger institutes_set_updated_at
  before update on public.institutes
  for each row execute function public.set_updated_at();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
```

- [ ] **Step 4: Apply migrations and run the test**

Run: `npm run db:reset && npm run test:db`
Expected: PASS — 13/13.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0001_init_schema.sql supabase/tests/0001_schema.test.sql
git commit -m "feat(db): institutes + profiles schema with claim helpers"
```

---

## Task 4: RLS policies + tenant-isolation tests (the security backbone)

**Files:**
- Create: `supabase/migrations/0002_rls_policies.sql`
- Test: `supabase/tests/0002_rls_isolation.test.sql`

- [ ] **Step 1: Write the failing isolation test**

This test seeds two institutes and simulates two users by setting the JWT claims that `auth.jwt()` reads, then asserts each user sees only their own tenant.

`supabase/tests/0002_rls_isolation.test.sql`:
```sql
begin;
select plan(5);

-- Seed two tenants and one profile each (as superuser, RLS not yet applied to setup)
insert into public.institutes (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Alpha Coaching'),
  ('22222222-2222-2222-2222-222222222222', 'Beta Coaching');

-- Fake auth users (auth.users is writable in test context)
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin-a@test.dev'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'admin-b@test.dev');

insert into public.profiles (id, institute_id, role, full_name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin', 'Admin A'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'admin', 'Admin B');

-- Act as Admin A by setting the role + JWT claims that auth.jwt()/auth.uid() read.
-- (Inlined rather than using a tests.* helper, which isn't guaranteed to exist.)
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object(
  'sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'institute_id', '11111111-1111-1111-1111-111111111111',
  'user_role', 'admin')::text, true);

-- Admin A sees only Alpha
select is(
  (select count(*) from public.institutes)::int, 1,
  'Admin A sees exactly one institute');
select is(
  (select name from public.institutes), 'Alpha Coaching',
  'Admin A sees only Alpha');

-- Admin A cannot read Admin B's profile
select is(
  (select count(*) from public.profiles
    where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')::int, 0,
  'Admin A cannot see Beta profile');

-- Admin A cannot insert a profile into Beta (cross-tenant write blocked)
select throws_ok(
  $i$ insert into public.profiles (id, institute_id, role)
      values (gen_random_uuid(), '22222222-2222-2222-2222-222222222222', 'teacher') $i$,
  '42501',
  'new row violates row-level security policy for table "profiles"',
  'Admin A cannot write into Beta');

-- Switch to Admin B: sees only Beta
select set_config('request.jwt.claims', json_build_object(
  'sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'institute_id', '22222222-2222-2222-2222-222222222222',
  'user_role', 'admin')::text, true);
select is(
  (select name from public.institutes), 'Beta Coaching',
  'Admin B sees only Beta');

select * from finish();
rollback;
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — RLS not enabled, so Admin A currently sees both institutes.

- [ ] **Step 3: Write the RLS policy migration**

`supabase/migrations/0002_rls_policies.sql`:
```sql
-- Enable RLS
alter table public.institutes enable row level security;
alter table public.profiles  enable row level security;

-- INSTITUTES: a user may read only their own institute.
create policy institutes_select_own
  on public.institutes for select
  using (id = public.jwt_institute_id());

-- Only admins may update their own institute.
create policy institutes_update_admin
  on public.institutes for update
  using (id = public.jwt_institute_id() and public.jwt_role() = 'admin')
  with check (id = public.jwt_institute_id() and public.jwt_role() = 'admin');

-- PROFILES: read profiles within your institute.
create policy profiles_select_same_tenant
  on public.profiles for select
  using (institute_id = public.jwt_institute_id());

-- Admins manage profiles within their institute; non-admins may update only themselves.
create policy profiles_insert_admin
  on public.profiles for insert
  with check (institute_id = public.jwt_institute_id()
              and public.jwt_role() = 'admin');

create policy profiles_update_self_or_admin
  on public.profiles for update
  using (institute_id = public.jwt_institute_id()
         and (id = auth.uid() or public.jwt_role() = 'admin'))
  with check (institute_id = public.jwt_institute_id());

create policy profiles_delete_admin
  on public.profiles for delete
  using (institute_id = public.jwt_institute_id()
         and public.jwt_role() = 'admin');
```

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npm run db:reset && npm run test:db`
Expected: PASS — 5/5 (plus Task 3's 13/13).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0002_rls_policies.sql supabase/tests/0002_rls_isolation.test.sql
git commit -m "feat(db): RLS policies with cross-tenant + role isolation tests"
```

- [ ] **Step 6: Privilege-escalation guard (found in adversarial review)**

The `profiles_update_self_or_admin` policy lets a user update their own row but its `WITH CHECK` only pins `institute_id` — so a non-admin could `UPDATE profiles SET role='admin'` on themselves. A column-level `REVOKE` won't work (all logged-in users share the `authenticated` DB role, so it would block real admins too). Fix with a `BEFORE UPDATE` trigger that gates the privileged columns on the JWT role.

`supabase/migrations/0003_profiles_privilege_guard.sql`:
```sql
-- Prevent non-admins from changing privileged columns on profiles (role/institute_id/id)
-- even though the row-update policy lets them edit their own row (name/phone).
create or replace function public.profiles_guard_privileged_columns()
returns trigger language plpgsql
set search_path = '' as $$
begin
  if public.jwt_role() is distinct from 'admin' then
    if new.role is distinct from old.role
       or new.institute_id is distinct from old.institute_id
       or new.id is distinct from old.id then
      raise exception 'only admins may change role, institute_id, or id'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_privileged_columns
  before update on public.profiles
  for each row execute function public.profiles_guard_privileged_columns();
```

Append these regression assertions to `supabase/tests/0002_rls_isolation.test.sql` (and bump `plan(5)` → `plan(9)`). Seed a teacher in Alpha at the top with the other seeds:
```sql
-- (add to the auth.users + profiles seed block at the top of the file)
-- auth.users: ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'teacher-a@test.dev')
-- profiles:   ('cccccccc-...-cccc', '111...111', 'teacher', 'Teacher A')
```
```sql
-- Act as Teacher A (Alpha, non-admin)
select set_config('request.jwt.claims', json_build_object(
  'sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'institute_id', '11111111-1111-1111-1111-111111111111',
  'user_role', 'teacher')::text, true);

select lives_ok(
  $u$ update public.profiles set full_name = 'Teacher A Edited'
      where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc' $u$,
  'teacher can edit own non-privileged columns');

select throws_ok(
  $u$ update public.profiles set role = 'admin'
      where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc' $u$,
  '42501', null, 'teacher cannot self-promote to admin');

select throws_ok(
  $u$ update public.profiles set institute_id = '22222222-2222-2222-2222-222222222222'
      where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc' $u$,
  '42501', null, 'teacher cannot move self to another institute');

-- Act as Admin A: promoting a teacher in their own tenant IS allowed
select set_config('request.jwt.claims', json_build_object(
  'sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'institute_id', '11111111-1111-1111-1111-111111111111',
  'user_role', 'admin')::text, true);
select lives_ok(
  $u$ update public.profiles set role = 'admin'
      where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc' $u$,
  'admin can promote a teacher in their tenant');
```

Commit:
```bash
git add supabase/migrations/0003_profiles_privilege_guard.sql supabase/tests/0002_rls_isolation.test.sql
git commit -m "fix(db): block non-admin privilege escalation on profiles (role/institute_id/id)"
```

> Note: the access-token hook (Task 6) must source `user_role`/`institute_id` strictly from the `profiles` row, never from client input — RLS trusts the JWT claim, so the hook is the other half of this defense.

---

## Task 5: Institute creation via service-role RPC (test-first)

Onboarding has a chicken-and-egg problem: a brand-new admin has **no** `institute_id` claim yet, so RLS would block them from creating an institute or their own profile. Solution: a `security definer` RPC that atomically creates the institute and the caller's admin profile, callable by any authenticated user who does not yet have a profile.

**Files:**
- Modify: `supabase/migrations/0001_init_schema.sql` (append RPC) — or new `0004_onboarding_rpc.sql`
- Create: `supabase/migrations/0004_onboarding_rpc.sql`
- Test: append to `supabase/tests/0002_rls_isolation.test.sql` OR new `supabase/tests/0003_onboarding.test.sql`

- [ ] **Step 1: Write the failing onboarding test**

`supabase/tests/0003_onboarding.test.sql`:
```sql
begin;
select plan(3);

insert into auth.users (id, email) values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'new-admin@test.dev');

-- Act as a fresh user with NO institute_id claim
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims',
  json_build_object('sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc')::text, true);

-- Create institute via RPC
select lives_ok(
  $r$ select public.create_institute('Gamma Coaching', 'Owner Name') $r$,
  'fresh user can create an institute');

select is(
  (select count(*) from public.profiles
     where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc')::int, 1,
  'admin profile was created for the caller');

select is(
  (select role::text from public.profiles
     where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'), 'admin',
  'caller is the institute admin');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — function `create_institute` does not exist.

- [ ] **Step 3: Write the onboarding RPC**

`supabase/migrations/0004_onboarding_rpc.sql`:
```sql
-- Atomically create an institute and make the caller its admin.
-- security definer bypasses RLS, but guards prevent misuse:
--   * caller must be authenticated
--   * caller must NOT already have a profile (one institute per first-run)
create or replace function public.create_institute(
  institute_name text,
  owner_full_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_institute_id uuid;
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if exists (select 1 from public.profiles where id = caller) then
    raise exception 'user already belongs to an institute' using errcode = '23505';
  end if;

  insert into public.institutes (name) values (institute_name)
  returning id into new_institute_id;

  insert into public.profiles (id, institute_id, role, full_name)
  values (caller, new_institute_id, 'admin', owner_full_name);

  return new_institute_id;
end $$;

revoke all on function public.create_institute(text, text) from public;
grant execute on function public.create_institute(text, text) to authenticated;

-- A user must be able to read their own profile row even before their JWT
-- carries an institute_id claim (e.g. immediately after onboarding, pre-refresh).
-- Only ever exposes the caller's own row, so cross-tenant isolation is unaffected.
create policy profiles_select_own
  on public.profiles for select
  using (id = auth.uid());
```

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run db:reset && npm run test:db`
Expected: PASS — 3/3.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0004_onboarding_rpc.sql supabase/tests/0003_onboarding.test.sql
git commit -m "feat(db): create_institute onboarding RPC with guards + tests"
```

---

## Task 6: JWT claims via custom access token hook

So that `institute_id` and `user_role` appear in `auth.jwt()` (and thus drive RLS), add a Postgres access-token hook and register it in `config.toml`.

**Files:**
- Create: `supabase/migrations/0005_access_token_hook.sql`
- Modify: `supabase/config.toml`
- Test: `supabase/tests/0004_claims_hook.test.sql`

> Security requirement (from Task 4 review): the hook MUST read `institute_id` and `role` from the `profiles` table by `user_id`, and never echo any client-supplied claim. This is the trusted source that makes the RLS `jwt_role()`/`jwt_institute_id()` checks safe.

- [ ] **Step 1: Write the failing hook test**

`supabase/tests/0004_claims_hook.test.sql`:
```sql
begin;
select plan(3);

insert into public.institutes (id, name) values
  ('33333333-3333-3333-3333-333333333333', 'Delta Coaching');
insert into auth.users (id, email) values
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'd@test.dev');
insert into public.profiles (id, institute_id, role) values
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', '33333333-3333-3333-3333-333333333333', 'teacher');

-- The hook receives an event jsonb and returns claims merged in.
select is(
  public.custom_access_token_hook(
    jsonb_build_object('user_id', 'dddddddd-dddd-dddd-dddd-dddddddddddd',
                       'claims', '{}'::jsonb)
  ) -> 'claims' ->> 'institute_id',
  '33333333-3333-3333-3333-333333333333',
  'hook injects institute_id');

select is(
  public.custom_access_token_hook(
    jsonb_build_object('user_id', 'dddddddd-dddd-dddd-dddd-dddddddddddd',
                       'claims', '{}'::jsonb)
  ) -> 'claims' ->> 'user_role',
  'teacher',
  'hook injects user_role');

-- Critical: GoTrue runs the hook AS supabase_auth_admin under RLS. Without an explicit
-- GRANT + permissive policy the hook reads zero rows and injects no claims.
-- NOTE: the local `postgres` test role is not a superuser and not a member of
-- supabase_auth_admin, so `set role supabase_auth_admin` is rejected here — we cannot
-- exercise the row-read path directly in pgTAP. We assert the GRANT is present; the
-- full hook-under-RLS path is verified end-to-end by the Task 14 e2e login.
select is(
  has_table_privilege('supabase_auth_admin', 'public.profiles', 'SELECT'),
  true,
  'supabase_auth_admin can SELECT profiles (required for token hook under RLS)');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — `custom_access_token_hook` does not exist.

- [ ] **Step 3: Write the hook function**

`supabase/migrations/0005_access_token_hook.sql`:
```sql
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
as $$
declare
  claims jsonb := event -> 'claims';
  p record;
begin
  select institute_id, role into p
  from public.profiles
  where id = (event ->> 'user_id')::uuid;

  if p.institute_id is not null then
    claims := jsonb_set(claims, '{institute_id}', to_jsonb(p.institute_id::text));
    claims := jsonb_set(claims, '{user_role}',    to_jsonb(p.role::text));
  end if;

  return jsonb_set(event, '{claims}', claims);
end $$;

-- The auth admin role must be able to run the hook.
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;

-- GoTrue calls the hook AS supabase_auth_admin. The function is not SECURITY DEFINER,
-- so it reads public.profiles under that role + RLS. Without these, the read returns
-- zero rows and claims are never injected (login silently yields no institute_id/role).
grant usage on schema public to supabase_auth_admin;
grant select on public.profiles to supabase_auth_admin;
create policy profiles_select_auth_admin
  on public.profiles for select
  to supabase_auth_admin
  using (true);
```

- [ ] **Step 4: Register the hook in `config.toml`**

Add to `supabase/config.toml`:
```toml
[auth.hook.custom_access_token]
enabled = true
uri = "pg-functions://postgres/public/custom_access_token_hook"
```

- [ ] **Step 5: Reset and run tests**

Run: `npm run db:reset && npm run test:db`
Expected: PASS — 2/2 (all suites green).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0005_access_token_hook.sql supabase/config.toml supabase/tests/0004_claims_hook.test.sql
git commit -m "feat(db): JWT claims via custom access token hook + test"
```

---

## Task 7: Supabase client wiring

**Files:**
- Create: `lib/supabase/client.ts`, `lib/supabase/server.ts`, `lib/supabase/admin.ts`

- [ ] **Step 1: Browser client**

`lib/supabase/client.ts`:
```ts
import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )
}
```

- [ ] **Step 2: Server client (cookie-bound, RLS-scoped)**

`lib/supabase/server.ts`:
```ts
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function createClient() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          try {
            toSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options))
          } catch {
            // called from a Server Component; middleware refreshes the session
          }
        },
      },
    },
  )
}
```

- [ ] **Step 3: Service-role client (server-only; bypasses RLS — use sparingly)**

`lib/supabase/admin.ts`:
```ts
import 'server-only'
import { createClient } from '@supabase/supabase-js'

export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}
```

- [ ] **Step 4: Install the `server-only` guard package**

Run: `npm install server-only`
Expected: package added.

- [ ] **Step 5: Verify type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add lib/supabase package.json package-lock.json
git commit -m "feat: supabase browser/server/admin clients"
```

---

## Task 8: Auth helpers (unit-tested)

**Files:**
- Create: `lib/auth.ts`
- Test: `tests/unit/auth.test.ts`
- Create: `vitest.config.ts`

- [ ] **Step 1: Add Vitest config**

`vitest.config.ts` (the `@` alias must be resolved so `@/lib/...` imports work in tests):
```ts
import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./', import.meta.url)) } },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] },
})
```

- [ ] **Step 2: Write the failing unit test for `requireRole`**

`tests/unit/auth.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { assertRole, type Profile } from '@/lib/auth'

const profile = (role: Profile['role']): Profile =>
  ({ id: 'u1', institute_id: 'i1', role, full_name: null, phone: null })

describe('assertRole', () => {
  it('passes when role is allowed', () => {
    expect(() => assertRole(profile('admin'), ['admin'])).not.toThrow()
  })
  it('throws when role is not allowed', () => {
    expect(() => assertRole(profile('parent'), ['admin', 'teacher']))
      .toThrowError(/forbidden/i)
  })
  it('throws when profile is null', () => {
    expect(() => assertRole(null, ['admin'])).toThrowError(/unauthenticated/i)
  })
})
```

- [ ] **Step 3: Run to confirm it fails**

Run: `npm run test:unit`
Expected: FAIL — `@/lib/auth` not found.

- [ ] **Step 4: Implement `lib/auth.ts`**

`lib/auth.ts`:
```ts
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export type Role = 'admin' | 'teacher' | 'parent' | 'student'

export type Profile = {
  id: string
  institute_id: string
  role: Role
  full_name: string | null
  phone: string | null
}

/** Pure guard — no I/O, fully unit-testable. */
export function assertRole(profile: Profile | null, allowed: Role[]): asserts profile is Profile {
  if (!profile) throw new Error('unauthenticated')
  if (!allowed.includes(profile.role)) throw new Error('forbidden')
}

/** Fetch the current user's profile (RLS-scoped). Null if no session/profile. */
export async function getSessionProfile(): Promise<Profile | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('profiles')
    .select('id, institute_id, role, full_name, phone')
    .eq('id', user.id)
    .maybeSingle()
  return (data as Profile) ?? null
}

/** Server-component guard: redirect unauthenticated -> /login, profileless -> /onboarding. */
export async function requireProfile(): Promise<Profile> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const profile = await getSessionProfile()
  if (!profile) redirect('/onboarding')
  return profile
}
```

- [ ] **Step 5: Run to confirm it passes**

Run: `npm run test:unit`
Expected: PASS — 3/3.

- [ ] **Step 6: Commit**

```bash
git add lib/auth.ts tests/unit/auth.test.ts vitest.config.ts
git commit -m "feat: auth helpers with role guard unit tests"
```

---

## Task 9: Auth middleware (session refresh)

**Files:**
- Create: `middleware.ts`

- [ ] **Step 1: Implement middleware to refresh the Supabase session cookie**

`middleware.ts`:
```ts
import { type NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          toSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options))
        },
      },
    },
  )

  await supabase.auth.getUser() // refreshes the token (re-runs the claims hook)
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons|.*\\.png$).*)'],
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 3: Commit**

```bash
git add middleware.ts
git commit -m "feat: session-refresh middleware"
```

---

## Task 10: Login page (OTP)

**Files:**
- Create: `app/(auth)/login/page.tsx`
- Modify: `app/page.tsx`

- [ ] **Step 1: Implement OTP login (email magic-code)**

`app/(auth)/login/page.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const { error } = await supabase.auth.signInWithOtp({ email })
    if (error) setError(error.message); else setSent(true)
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
    if (error) { setError(error.message); return }
    router.push('/dashboard')
  }

  return (
    <main style={{ maxWidth: 360, margin: '4rem auto', fontFamily: 'system-ui' }}>
      <h1>MyClass Online — Sign in</h1>
      {!sent ? (
        <form onSubmit={sendCode}>
          <input type="email" required placeholder="you@example.com"
                 value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit">Send code</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <input inputMode="numeric" required placeholder="6-digit code"
                 value={code} onChange={(e) => setCode(e.target.value)} />
          <button type="submit">Verify</button>
        </form>
      )}
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
    </main>
  )
}
```

- [ ] **Step 2: Make `app/page.tsx` route by session**

`app/page.tsx`:
```tsx
import { redirect } from 'next/navigation'
import { getSessionProfile } from '@/lib/auth'

export default async function Home() {
  const profile = await getSessionProfile()
  redirect(profile ? '/dashboard' : '/login')
}
```

- [ ] **Step 3: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 4: Commit**

```bash
git add "app/(auth)/login/page.tsx" app/page.tsx
git commit -m "feat: OTP login page + session-based root redirect"
```

---

## Task 11: Onboarding page (create institute)

**Files:**
- Create: `app/onboarding/page.tsx`

- [ ] **Step 1: Implement onboarding form that calls the `create_institute` RPC**

`app/onboarding/page.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function OnboardingPage() {
  const router = useRouter()
  const supabase = createClient()
  const [name, setName] = useState('')
  const [owner, setOwner] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.rpc('create_institute', {
      institute_name: name, owner_full_name: owner || null,
    })
    if (error) { setError(error.message); setBusy(false); return }
    // Force a token refresh so new institute_id/user_role claims are issued.
    await supabase.auth.refreshSession()
    router.push('/dashboard')
  }

  return (
    <main style={{ maxWidth: 420, margin: '4rem auto', fontFamily: 'system-ui' }}>
      <h1>Create your institute</h1>
      <form onSubmit={submit}>
        <input required placeholder="Institute name"
               value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Your name"
               value={owner} onChange={(e) => setOwner(e.target.value)} />
        <button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create institute'}</button>
      </form>
      {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}
    </main>
  )
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 3: Commit**

```bash
git add app/onboarding/page.tsx
git commit -m "feat: institute onboarding page"
```

---

## Task 12: Role-aware dashboard shell

**Files:**
- Create: `app/dashboard/layout.tsx`, `app/dashboard/page.tsx`

- [ ] **Step 1: Server-guarded layout**

`app/dashboard/layout.tsx`:
```tsx
import { requireProfile } from '@/lib/auth'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile() // redirects if unauth / no profile
  return (
    <div style={{ fontFamily: 'system-ui' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', padding: '0.75rem 1rem', borderBottom: '1px solid #ddd' }}>
        <strong>MyClass Online</strong>
        <span>{profile.full_name ?? 'User'} · {profile.role}</span>
      </header>
      <main style={{ padding: '1rem' }}>{children}</main>
    </div>
  )
}
```

- [ ] **Step 2: Role landing page**

`app/dashboard/page.tsx`:
```tsx
import { requireProfile } from '@/lib/auth'

const ROLE_GREETING: Record<string, string> = {
  admin: 'Manage your institute, teachers, students, fees, and notices.',
  teacher: 'Take attendance and manage your batches.',
  parent: "View your child's attendance, fees, and notices.",
  student: 'View your attendance and notices.',
}

export default async function DashboardPage() {
  const profile = await requireProfile()
  return (
    <section>
      <h1>Welcome{profile.full_name ? `, ${profile.full_name}` : ''}</h1>
      <p>{ROLE_GREETING[profile.role]}</p>
    </section>
  )
}
```

- [ ] **Step 3: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 4: Commit**

```bash
git add app/dashboard
git commit -m "feat: role-aware dashboard shell"
```

---

## Task 13: PWA shell (manifest + service worker)

> **As built:** on Next.js 16 (Turbopack-default build), the `@ducanh2912/next-pwa` plugin
> route was abandoned in favor of a hand-written static `public/sw.js` (cache-first GET) plus a
> `app/sw-register.tsx` client component that registers it in production, and `manifest` wired
> via `app/layout.tsx` metadata. `next-pwa` was uninstalled. The Step 3 instructions below
> (next-pwa) are superseded; the manifest/icons/metadata steps still apply.

**Files:**
- Create: `public/manifest.webmanifest`, `public/icons/icon-192.png`, `public/icons/icon-512.png`
- Modify: `next.config.mjs`, `app/layout.tsx`

- [ ] **Step 1: Add the web manifest**

`public/manifest.webmanifest`:
```json
{
  "name": "MyClass Online",
  "short_name": "MyClass",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#1f2937",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable" }
  ]
}
```

- [ ] **Step 2: Add placeholder icons**

Run:
```bash
npx --yes @squoosh/cli --version >$null 2>&1
```
If no icon tooling is available, create two solid PNGs (192×192 and 512×512) at `public/icons/`. Any valid PNG of the correct dimensions is acceptable for Phase 0; final branding comes later.

- [ ] **Step 3a: Swap to the App-Router-compatible PWA package**

The scaffold installed `next-pwa@5`, which is Webpack/Pages-Router-era and does **not** work with the scaffolded Next.js 16 (App Router + Turbopack-default dev). Replace it with the maintained drop-in:

Run:
```bash
npm uninstall next-pwa
npm install @ducanh2912/next-pwa
```
Expected: `@ducanh2912/next-pwa` in dependencies, `next-pwa` removed.

- [ ] **Step 3b: Wire the PWA plugin in `next.config.mjs`**

`next.config.mjs`:
```js
import withPWAInit from '@ducanh2912/next-pwa'

const withPWA = withPWAInit({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  register: true,
})

/** @type {import('next').NextConfig} */
const nextConfig = {}

export default withPWA(nextConfig)
```

Note: if a production `npm run build` still does not emit `public/sw.js` due to Turbopack, build the PWA check with the Webpack builder (`next build` without `--turbopack`) — `@ducanh2912/next-pwa` injects via the `webpack()` hook. Confirm `public/sw.js` is generated in the production build.

- [ ] **Step 4: Link the manifest in the root layout**

In `app/layout.tsx`, add to the exported `metadata`:
```ts
export const metadata = {
  title: 'MyClass Online',
  manifest: '/manifest.webmanifest',
}
```

- [ ] **Step 5: Add generated SW artifacts to `.gitignore`**

Append to `.gitignore`:
```
public/sw.js
public/workbox-*.js
```

- [ ] **Step 6: Verify production build generates the SW**

Run: `npm run build`
Expected: build succeeds and reports a generated service worker.

- [ ] **Step 7: Commit**

```bash
git add public/manifest.webmanifest public/icons next.config.mjs app/layout.tsx .gitignore
git commit -m "feat: PWA shell (manifest + service worker + installability)"
```

---

## Task 14: E2E smoke — onboarding happy path

**Files:**
- Create: `playwright.config.ts`, `tests/e2e/onboarding.spec.ts`

- [ ] **Step 1: Playwright config**

`playwright.config.ts`:
```ts
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://127.0.0.1:3000' },
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
```

- [ ] **Step 1b: Enable email OTP codes (required — default templates omit the code)**

`signInWithOtp({ email })` sends the **magic-link** template, whose Supabase default contains only a link, not the 6-digit code our login page asks for. Add a template that includes `{{ .Token }}`:

`supabase/templates/magic_link.html`:
```html
<h2>Your MyClass Online sign-in code</h2>
<p>Enter this code to sign in:</p>
<p style="font-size:24px;font-weight:bold;letter-spacing:3px">{{ .Token }}</p>
```
Register it in `supabase/config.toml` (under `[auth.email]`):
```toml
[auth.email.template.magic_link]
subject = "Your MyClass Online sign-in code"
content_path = "./supabase/templates/magic_link.html"
```
Apply with `npm run db:reset` (restarts the stack and reloads config). VERIFY empirically: trigger one OTP and confirm the Mailpit message (http://127.0.0.1:54324) actually contains a 6-digit code. If a brand-new user's email uses a different template (e.g. `confirmation`), customize THAT template with `{{ .Token }}` instead — inspect the received mail to decide.

- [ ] **Step 2: Write the e2e test (reads the OTP from Mailpit; verifies hook claims from the auth cookie)**

`tests/e2e/onboarding.spec.ts`:
```ts
import { test, expect } from '@playwright/test'

const MAILPIT = 'http://127.0.0.1:54324'

// Poll Mailpit for the newest message to `email` and extract the 6-digit OTP.
async function latestOtp(email: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const list = await fetch(`${MAILPIT}/api/v1/messages?limit=50`).then((r) => r.json())
    const msg = (list.messages ?? []).find((m: any) =>
      (m.To ?? []).some((t: any) => t.Address?.toLowerCase() === email.toLowerCase()),
    )
    if (msg) {
      const full = await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`).then((r) => r.json())
      const body = `${full.Text ?? ''} ${full.HTML ?? ''}`
      const m = body.match(/\b(\d{6})\b/)
      if (m) return m[1]
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`OTP email for ${email} not found in Mailpit`)
}

test('new user signs up, creates institute, lands on dashboard', async ({ page, context }) => {
  const email = `e2e_${Date.now()}@test.dev`

  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()

  const otp = await latestOtp(email)
  await page.getByPlaceholder('6-digit code').fill(otp)
  await page.getByRole('button', { name: 'Verify' }).click()

  // No profile yet -> redirected to onboarding
  await expect(page).toHaveURL(/\/onboarding/)
  await page.getByPlaceholder('Institute name').fill('E2E Coaching')
  await page.getByRole('button', { name: /Create institute/ }).click()

  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByText(/Manage your institute/)).toBeVisible()

  // True end-to-end check of the Task 6 access-token hook: @supabase/ssr stores the
  // session in cookies (sb-*-auth-token, possibly chunked + "base64-" prefixed).
  // Reconstruct it, decode the JWT, and assert the hook injected the claims.
  const cookies = await context.cookies()
  const parts = cookies
    .filter((c) => /-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name))
  expect(parts.length, 'auth-token cookie must exist').toBeGreaterThan(0)
  let raw = decodeURIComponent(parts.map((c) => c.value).join(''))
  if (raw.startsWith('base64-')) raw = Buffer.from(raw.slice('base64-'.length), 'base64').toString('utf8')
  const session = JSON.parse(raw)
  const payload = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64').toString('utf8'))
  expect(payload.institute_id, 'JWT must carry institute_id claim from the hook').toBeTruthy()
  expect(payload.user_role).toBe('admin')
})
```

> The claim assertion is the only true end-to-end check for the Task 6 hook — it fails if
> GoTrue cannot read `profiles` as `supabase_auth_admin` (grant/policy missing) or the hook
> isn't registered in `config.toml`. The cookie name/format is environment-dependent; if the
> decode fails, inspect `await context.cookies()` and adjust parsing (the assertion intent
> stays: institute_id present, user_role === 'admin').

- [ ] **Step 3: Run the e2e test (local stack + app must be up)**

Run: `npm run test:e2e`
Expected: PASS — 1/1.

- [ ] **Step 4: Commit**

```bash
git add playwright.config.ts tests/e2e/onboarding.spec.ts \
  supabase/templates/magic_link.html supabase/config.toml
git commit -m "test(e2e): onboarding happy path + email OTP template"
```

---

## Task 15: CI pipeline

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 1: Add CI that runs DB tests, unit tests, and build**

`.github/workflows/ci.yml`:
```yaml
name: ci
on:
  push: { branches: [main] }
  pull_request:
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - uses: supabase/setup-cli@v1
        with: { version: latest }
      - run: supabase start
      - name: Database + RLS tests
        run: supabase test db
      - name: Unit tests
        run: npm run test:unit
      - name: Build
        run: npm run build
        env:
          NEXT_PUBLIC_SUPABASE_URL: http://127.0.0.1:54321
          NEXT_PUBLIC_SUPABASE_ANON_KEY: dummy-anon-key-for-build
```

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: run db/RLS tests, unit tests, and build"
```

---

## Definition of Done (Phase 0)

- [x] `npm run test:db` is green (28 tests): schema, **cross-tenant + role RLS isolation**, privilege-escalation guard, onboarding RPC, and claims-hook tests all pass.
- [x] `npm run test:unit` is green (3 tests).
- [x] `npm run test:e2e` passes the onboarding happy path locally (incl. JWT claim verification).
- [x] A new user can: request an OTP → verify → be sent to onboarding → create an institute → land on a role-aware dashboard as `admin`.
- [x] The app is installable as a PWA (manifest + service worker present in a production build).
- [x] CI runs the **db/RLS tests, unit tests, and build** on every PR. (NOTE: CI does **not** yet run `test:e2e` — it needs the app server + Mailpit; wiring e2e into CI is a tracked follow-up. Until then the hook's full runtime path is gated by a local `test:e2e` run.)

---

## Notes for Later Phases

- Every later-phase table repeats the Task 4 pattern: add `institute_id`, `enable row level security`, write select/insert/update/delete policies keyed on `jwt_institute_id()` + `jwt_role()`, and add a pgTAP isolation test before writing app code.
- Parent/student profiles will be created by admins/teachers (the `profiles_insert_admin` policy already allows this) and linked to `students.profile_id` in Phase 1/5.
- **Deferred from Phase 0 (raised in review, intentionally not done yet):**
  - `institutes` slug/subdomain + uniqueness — depends on an unmade routing decision (subdomain vs path-based tenant URLs). Decide during Phase 1, add a migration then. A bare `unique(name)` is wrong (distinct institutes may share a name).
  - `institutes.plan` validation (enum or check constraint) — defer until plan tiers are actually defined (pricing phase), to avoid baking in guessed tier names.
  - **`middleware.ts` → `proxy.ts`**: Next.js 16 deprecates the `middleware` file convention in favor of `proxy` (build emits a deprecation warning). The current `middleware.ts` works; migrate to the `proxy.ts` convention in a small follow-up before the warning becomes a hard error in a future Next major.
  - **Wire `test:e2e` into CI** — needs the app server + Supabase + Mailpit + a Playwright browser in the workflow. Until done, the access-token hook's full runtime path is only verified by a local e2e run.
  - **Dead `lint` script** — `package.json` uses `next lint`, removed in Next 16 (migrated to the ESLint CLI). Fix the script (and add an `eslint.config` if needed) or drop it. CI does not run lint, so no pipeline impact today.
  - **Service worker strategy** — `public/sw.js` is a minimal cache-first SW with a static `myclass-v1` cache that isn't busted on activate; cache-first on HTML navigations can serve stale pages after deploy. Revisit with a network-first (or stale-while-revalidate) strategy + cache versioning when offline UX matters.
  - **Cosmetics** — `app/layout.tsx` still has the `create-next-app` boilerplate `description`; the plan's intro text says "Next.js 15" but the app was scaffolded as Next 16.
