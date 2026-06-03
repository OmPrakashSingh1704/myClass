# Phase 5 — Portal + Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin-provisioned parent/student logins linked to a student, a read-only portal (their/child's attendance, fees, notices), and a downloadable PDF student report — completing V1.

**Architecture:** `students.profile_id` + `parent_links` link logins to students. An admin-only Server Action (`provisionMember`) creates accounts via the service role (idempotent by email); provisioned users sign in with email OTP. A `SECURITY DEFINER` `is_my_student()` (+ `is_my_invoice`, `session_has_my_student`) extends the existing SELECT policies so portal roles read only their own/child's rows; writes stay admin/teacher-only. A second Edge Function `student-report` (Deno + `pdf-lib`) renders the report, authorized by RLS (reads as the caller).

**Tech Stack:** Supabase Postgres + RLS, pgTAP, Supabase Edge Functions (Deno) + `npm:pdf-lib`, Next.js 16 App Router + TS (Server Actions), `@supabase/ssr`, service-role admin client, Vitest, Playwright.

> Provisioning is the **invite flow** prior phases flagged as missing; it unlocks multi-member institutes and the first real two-user e2e.

---

## File Structure

```
supabase/migrations/
  0020_portal_schema.sql        students.profile_id + parent_links
  0021_portal_rls.sql           is_my_student/is_my_invoice/session_has_my_student + extend SELECT policies + parent_links RLS
supabase/tests/
  0018_portal_schema.test.sql
  0019_portal_rls.test.sql       portal read isolation (student/parent/cross-student/cross-tenant/no-writes)
supabase/functions/
  student-report/index.ts        Edge Function (Deno + npm:pdf-lib)
lib/reports/
  student-report.ts              buildReportModel (pure, unit-tested; mirrors the function's assembly)
lib/portal/
  my-students.ts                 resolveMyStudents (server: which students the portal user may view)
app/dashboard/
  page.tsx                       (modify) portal links for parent/student; admin link to /dashboard/students
  students/page.tsx              admin: list institute students + provision logins
  students/provision-form.tsx    client: calls provisionMember
  students/actions.ts            'use server' provisionMember
  me/attendance/page.tsx         portal: my/child attendance
  me/fees/page.tsx               portal: my/child fees
  me/student-switcher.tsx        client: parent child selector (?studentId=)
  download-report.tsx            client: invoke student-report, download blob
tests/unit/student-report.test.ts
tests/e2e/portal.spec.ts         admin provisions student login -> student logs in -> portal + report
```

---

## Task 1: Portal schema (students.profile_id + parent_links) + pgTAP test

**Files:**
- Create: `supabase/migrations/0020_portal_schema.sql`
- Test: `supabase/tests/0018_portal_schema.test.sql`

- [ ] **Step 1: Write the failing schema test**

`supabase/tests/0018_portal_schema.test.sql`:
```sql
begin;
select plan(8);

select has_column('public', 'students', 'profile_id', 'students.profile_id added');
select col_is_fk('public', 'students', 'profile_id', 'students.profile_id is a FK');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='students'
     and indexdef ilike '%unique%(profile_id)%' and indexdef ilike '%where (profile_id is not null)%'),
  1, 'students partial unique(profile_id) where not null');

select has_table('public', 'parent_links', 'parent_links exists');
select col_is_fk('public', 'parent_links', 'parent_profile_id', 'parent_links.parent_profile_id FK');
select col_is_fk('public', 'parent_links', 'student_id', 'parent_links.student_id FK');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='parent_links'
     and indexdef ilike '%unique%parent_profile_id%student_id%'),
  1, 'unique(parent_profile_id, student_id)');
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='parent_links' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'parent_links.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — column/table don't exist.

- [ ] **Step 3: Write the schema migration**

`supabase/migrations/0020_portal_schema.sql`:
```sql
alter table public.students
  add column profile_id uuid references public.profiles(id) on delete set null;
create unique index students_profile_uniq on public.students(profile_id) where profile_id is not null;

create table public.parent_links (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  parent_profile_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (parent_profile_id, student_id)
);
create index parent_links_parent_idx on public.parent_links(parent_profile_id);
create index parent_links_student_idx on public.parent_links(student_id);
```

- [ ] **Step 4: Apply and run**

Run: `npm run db:reset; npm run test:db`
Expected: PASS — this file 8/8 + all prior suites green. (Adjust an `indexdef` predicate only if formatting differs; set `plan()` to the real count if off.)

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0020_portal_schema.sql supabase/tests/0018_portal_schema.test.sql
git commit -m "feat(db): portal schema (students.profile_id + parent_links)"
```

---

## Task 2: Portal RLS — helpers + extend SELECT policies + parent_links RLS (security backbone)

**Files:**
- Create: `supabase/migrations/0021_portal_rls.sql`
- Test: `supabase/tests/0019_portal_rls.test.sql`

- [ ] **Step 1: Write the failing isolation test**

`supabase/tests/0019_portal_rls.test.sql`:
```sql
begin;
select plan(13);

insert into public.institutes (id, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'Inst A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Inst B');
-- staff
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000aa01', 'adminA@t.dev'),
  ('a0000000-0000-0000-0000-0000000000e1', 'T1@t.dev'),
  -- portal users:
  ('a0000000-0000-0000-0000-0000000000c1', 'stud1@t.dev'),  -- student login for S1
  ('a0000000-0000-0000-0000-0000000000d1', 'parent1@t.dev'),-- parent of S1
  ('b0000000-0000-0000-0000-00000000bb01', 'adminB@t.dev');
insert into public.profiles (id, institute_id, role) values
  ('a0000000-0000-0000-0000-00000000aa01', 'a0000000-0000-0000-0000-0000000000a1', 'admin'),
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000a1', 'teacher'),
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-0000000000a1', 'student'),
  ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000a1', 'parent'),
  ('b0000000-0000-0000-0000-00000000bb01', 'b0000000-0000-0000-0000-0000000000b1', 'admin');
insert into public.batches (id, institute_id, name) values
  ('00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000a1', 'Batch X');
insert into public.batch_teachers (institute_id, batch_id, teacher_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-0000000000e1');
-- S1 has the student login c1; S2 is another student
insert into public.students (id, institute_id, name, profile_id) values
  ('00000000-0000-0000-0000-0000000000c8', 'a0000000-0000-0000-0000-0000000000a1', 'S One', 'a0000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c9', 'a0000000-0000-0000-0000-0000000000a1', 'S Two', null);
insert into public.parent_links (institute_id, parent_profile_id, student_id) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c8');
insert into public.enrollments (institute_id, student_id, batch_id) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000b8'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000b8');
insert into public.attendance_sessions (id, institute_id, batch_id, date) values
  ('00000000-0000-0000-0000-0000000000f8', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b8', date '2026-06-01');
insert into public.attendance_records (institute_id, session_id, student_id, status) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-0000000000c8', 'present'),
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-0000000000c9', 'absent');
insert into public.fee_invoices (id, institute_id, student_id, amount, period_label) values
  ('00000000-0000-0000-0000-00000000a001', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c8', 1000, '2026-06'),
  ('00000000-0000-0000-0000-00000000a002', 'a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c9', 1000, '2026-06');

create or replace function pg_temp.act(uid text, inst text, role text) returns void
language plpgsql as $$ begin
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims',
    json_build_object('sub',uid,'institute_id',inst,'user_role',role)::text, true);
end $$;

-- STUDENT (login c1 = S1) reads ONLY S1
select pg_temp.act('a0000000-0000-0000-0000-0000000000c1','a0000000-0000-0000-0000-0000000000a1','student');
select is((select count(*)::int from public.students), 1, 'student sees only own student row');
select is((select name from public.students), 'S One', 'student sees S One');
select is((select count(*)::int from public.attendance_records), 1, 'student sees only own attendance');
select is((select count(*)::int from public.fee_invoices), 1, 'student sees only own invoices');
select is((select count(*)::int from public.attendance_sessions), 1, 'student sees the session of their record');
-- student CANNOT write attendance
select throws_ok(
  $i$ insert into public.attendance_records (session_id, student_id, status)
      values ('00000000-0000-0000-0000-0000000000f8','00000000-0000-0000-0000-0000000000c8','late') $i$,
  '42501', null, 'student cannot write attendance');

-- PARENT (d1, linked to S1) reads ONLY S1
select pg_temp.act('a0000000-0000-0000-0000-0000000000d1','a0000000-0000-0000-0000-0000000000a1','parent');
select is((select count(*)::int from public.students), 1, 'parent sees only their child');
select is((select count(*)::int from public.fee_invoices), 1, 'parent sees only child invoices');
select is((select count(*)::int from public.attendance_records), 1, 'parent sees only child attendance');
-- parent CANNOT post a notice
select throws_ok(
  $i$ insert into public.notices (title, created_by) values ('x','a0000000-0000-0000-0000-0000000000d1') $i$,
  '42501', null, 'parent cannot post notices');

-- Admin A still sees all (unchanged)
select pg_temp.act('a0000000-0000-0000-0000-00000000aa01','a0000000-0000-0000-0000-0000000000a1','admin');
select is((select count(*)::int from public.students), 2, 'admin sees all students');

-- Admin B (cross-tenant) sees none of A
select pg_temp.act('b0000000-0000-0000-0000-00000000bb01','b0000000-0000-0000-0000-0000000000b1','admin');
select is((select count(*)::int from public.students), 0, 'admin B sees no A students');
select is((select count(*)::int from public.attendance_records), 0, 'admin B sees no A attendance');

select * from finish();
rollback;
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:db`
Expected: FAIL — portal helpers/policy-extensions don't exist; student/parent see 0 rows (or pre-extension policies block them).

- [ ] **Step 3: Write the RLS migration**

`supabase/migrations/0021_portal_rls.sql`:
```sql
-- Portal ownership helpers (SECURITY DEFINER, recursion-safe).
create or replace function public.is_my_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.students s
                 where s.id = p_student and s.profile_id = auth.uid())
      or exists (select 1 from public.parent_links pl
                 where pl.student_id = p_student and pl.parent_profile_id = auth.uid())
$$;
create or replace function public.is_my_invoice(p_invoice uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fee_invoices i
                 where i.id = p_invoice and public.is_my_student(i.student_id))
$$;
create or replace function public.session_has_my_student(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attendance_records r
                 where r.session_id = p_session and public.is_my_student(r.student_id))
$$;
revoke all on function public.is_my_student(uuid) from public;
revoke all on function public.is_my_invoice(uuid) from public;
revoke all on function public.session_has_my_student(uuid) from public;
grant execute on function public.is_my_student(uuid) to authenticated;
grant execute on function public.is_my_invoice(uuid) to authenticated;
grant execute on function public.session_has_my_student(uuid) to authenticated;

-- Extend SELECT policies (drop + recreate with the portal OR-branch). Writes unchanged.
drop policy students_select on public.students;
create policy students_select on public.students for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_student(id)
              or public.is_my_student(id)));

drop policy attendance_records_select on public.attendance_records;
create policy attendance_records_select on public.attendance_records for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_session(session_id)
              or public.is_my_student(student_id)));

drop policy attendance_sessions_select on public.attendance_sessions;
create policy attendance_sessions_select on public.attendance_sessions for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_owns_batch(batch_id)
              or public.session_has_my_student(id)));

drop policy fee_invoices_select on public.fee_invoices;
create policy fee_invoices_select on public.fee_invoices for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_student(student_id)
              or public.is_my_student(student_id)));

drop policy fee_payments_select on public.fee_payments;
create policy fee_payments_select on public.fee_payments for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or public.teacher_can_access_invoice(invoice_id)
              or public.is_my_invoice(invoice_id)));

-- PARENT_LINKS: admin manages; a parent reads their own links.
alter table public.parent_links enable row level security;
create policy parent_links_select on public.parent_links for select
  using (institute_id = public.jwt_institute_id()
         and (public.jwt_role() = 'admin' or parent_profile_id = auth.uid()));
create policy parent_links_insert on public.parent_links for insert
  with check (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
create policy parent_links_delete on public.parent_links for delete
  using (institute_id = public.jwt_institute_id() and public.jwt_role() = 'admin');
```

NOTE: the `drop policy ... ; create policy ...` names must match the EXACTLY-existing policy names from prior migrations: `students_select` (0007), `attendance_records_select` / `attendance_sessions_select` (0011), `fee_invoices_select` / `fee_payments_select` (0015). If any name differs, find it via `select policyname from pg_policies where tablename='...'` and use the real name. Do NOT change the write policies.

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run db:reset; npm run test:db`
Expected: PASS — 13/13 here, all prior suites green (the prior RLS isolation tests for attendance/fees still pass because the OR-branch only ADDS portal access; teacher/admin/cross-tenant behavior is unchanged). Set `plan()` to the real count if it differs.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0021_portal_rls.sql supabase/tests/0019_portal_rls.test.sql
git commit -m "feat(db): portal read RLS (is_my_student) extends SELECT; parent_links RLS; isolation tests"
```

---

## Task 3: `provisionMember` Server Action + admin students/provision UI

**Files:**
- Create: `app/dashboard/students/actions.ts`, `app/dashboard/students/provision-form.tsx`, `app/dashboard/students/page.tsx`
- Modify: `app/dashboard/page.tsx`

- [ ] **Step 1: Server Action**

`app/dashboard/students/actions.ts`:
```ts
'use server'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export type ProvisionInput = { email: string; full_name: string; role: 'parent' | 'student'; student_id: string }

export async function provisionMember(input: ProvisionInput): Promise<{ ok: true; email: string }> {
  const caller = await requireProfile()
  if (caller.role !== 'admin') throw new Error('Forbidden: admin only')
  const email = input.email.trim().toLowerCase()
  if (!email) throw new Error('Email required')

  // Confirm the target student is in the caller's institute (RLS-scoped read).
  const rls = await createClient()
  const { data: student } = await rls.from('students')
    .select('id, profile_id').eq('id', input.student_id).maybeSingle()
  if (!student) throw new Error('Student not found in your institute')

  const admin = createAdminClient()

  // Find-or-create the auth user by email.
  let userId: string
  const created = await admin.auth.admin.createUser({ email, email_confirm: true })
  if (created.data?.user) {
    userId = created.data.user.id
  } else {
    // Already exists (or other error): look it up by email via an exact, service-role-only RPC
    // (avoids admin.listUsers() which is unfiltered + paginated at 50 → misses users at scale).
    const { data: foundId } = await admin.rpc('user_id_by_email', { p_email: email })
    if (!foundId) throw new Error(created.error?.message ?? 'Could not create or find user')
    userId = foundId as string
  }

  // Upsert profile; refuse to hijack a user already in another institute.
  const { data: existingProfile } = await admin.from('profiles')
    .select('institute_id, role').eq('id', userId).maybeSingle()
  if (existingProfile && existingProfile.institute_id !== caller.institute_id) {
    throw new Error('That email already belongs to another institute')
  }
  await admin.from('profiles').upsert({
    id: userId, institute_id: caller.institute_id, role: input.role, full_name: input.full_name || null,
  })

  // Link.
  if (input.role === 'student') {
    if (student.profile_id && student.profile_id !== userId) throw new Error('Student already has a login')
    const { error } = await admin.from('students').update({ profile_id: userId }).eq('id', input.student_id)
    if (error) throw new Error(error.message)
  } else {
    const { error } = await admin.from('parent_links')
      .upsert({ institute_id: caller.institute_id, parent_profile_id: userId, student_id: input.student_id },
              { onConflict: 'parent_profile_id,student_id' })
    if (error) throw new Error(error.message)
  }

  return { ok: true, email }
}
```

- [ ] **Step 2: Provision form (client)**

`app/dashboard/students/provision-form.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { provisionMember } from './actions'

export function ProvisionForm({ studentId }: { studentId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<'student' | 'parent'>('student')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const r = await provisionMember({ email, full_name: name, role, student_id: studentId })
      setMsg(`Login created for ${r.email}. They can sign in via OTP.`)
      setEmail(''); setName(''); router.refresh()
    } catch (err: any) {
      setMsg(err?.message ?? 'Failed')
    } finally { setBusy(false) }
  }

  if (!open) return <button onClick={() => setOpen(true)}>Add login</button>
  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <input required type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
      <select value={role} onChange={(e) => setRole(e.target.value as any)}>
        <option value="student">student</option><option value="parent">parent</option>
      </select>
      <button type="submit" disabled={busy}>{busy ? '…' : 'Create'}</button>
      <button type="button" onClick={() => setOpen(false)}>x</button>
      {msg && <span style={{ color: '#555' }}>{msg}</span>}
    </form>
  )
}
```

- [ ] **Step 3: Admin students page**

`app/dashboard/students/page.tsx`:
```tsx
import { redirect } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { ProvisionForm } from './provision-form'

export default async function StudentsPage() {
  const profile = await requireProfile()
  if (profile.role !== 'admin') redirect('/dashboard')
  const supabase = await createClient()
  const { data: students } = await supabase
    .from('students').select('id, name, roll_no, profile_id').order('name')

  return (
    <section>
      <h1>Students &amp; logins</h1>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th align="left">Name</th><th align="left">Roll</th><th align="left">Student login?</th><th /></tr></thead>
        <tbody>
          {(students ?? []).map((s) => (
            <tr key={s.id} style={{ borderTop: '1px solid #eee' }}>
              <td>{s.name}</td><td>{s.roll_no}</td><td>{s.profile_id ? 'yes' : '—'}</td>
              <td align="right"><ProvisionForm studentId={s.id} /></td>
            </tr>
          ))}
          {(students ?? []).length === 0 && <tr><td colSpan={4} style={{ color: '#666' }}>No students.</td></tr>}
        </tbody>
      </table>
    </section>
  )
}
```

- [ ] **Step 4: Dashboard link (admin)**

In `app/dashboard/page.tsx`, add: `{profile.role === 'admin' && <p><a href="/dashboard/students">→ Students &amp; logins</a></p>}`.

- [ ] **Step 5: Build**

Run: `npm run build`
Expected: success.

- [ ] **Step 6: Commit**

```bash
git add app/dashboard/students/actions.ts app/dashboard/students/provision-form.tsx app/dashboard/students/page.tsx app/dashboard/page.tsx
git commit -m "feat: admin provisions parent/student logins (Server Action + students page)"
```

---

## Task 4: `buildReportModel` helper (TDD)

**Files:**
- Create: `lib/reports/student-report.ts`
- Test: `tests/unit/student-report.test.ts`

- [ ] **Step 1: Write the failing unit test**

`tests/unit/student-report.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { buildReportModel } from '@/lib/reports/student-report'

describe('buildReportModel', () => {
  it('summarizes attendance and totals the fee ledger', () => {
    const m = buildReportModel(
      [{ status: 'present' }, { status: 'present' }, { status: 'absent' }, { status: 'late' }],
      [
        { title: 'June', amount: 1000, paid: 1000, balance: 0, status: 'paid' },
        { title: 'July', amount: 1000, paid: 400, balance: 600, status: 'partial' },
      ],
    )
    expect(m.attendance).toMatchObject({ present: 2, absent: 1, late: 1, marked: 4, pctPresent: 50 })
    expect(m.fees).toMatchObject({ totalAmount: 2000, totalPaid: 1400, totalBalance: 600 })
    expect(m.fees.rows.length).toBe(2)
  })
  it('handles no attendance (pctPresent null) and no fees', () => {
    const m = buildReportModel([], [])
    expect(m.attendance.pctPresent).toBeNull()
    expect(m.fees).toMatchObject({ totalAmount: 0, totalPaid: 0, totalBalance: 0 })
  })
})
```

- [ ] **Step 2: Run to confirm it fails**

Run: `npm run test:unit`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the helper**

`lib/reports/student-report.ts`:
```ts
export type AttRow = { status: 'present' | 'absent' | 'late' }
export type FeeRow = { title: string | null; amount: number; paid: number; balance: number; status: string }

export type ReportModel = {
  attendance: { present: number; absent: number; late: number; marked: number; pctPresent: number | null }
  fees: { rows: FeeRow[]; totalAmount: number; totalPaid: number; totalBalance: number }
}

/** Assemble the student report model from raw attendance + fee rows. Pure.
 *  Mirrors what the student-report Edge Function computes. */
export function buildReportModel(attendance: AttRow[], invoices: FeeRow[]): ReportModel {
  const present = attendance.filter((a) => a.status === 'present').length
  const absent = attendance.filter((a) => a.status === 'absent').length
  const late = attendance.filter((a) => a.status === 'late').length
  const marked = present + absent + late
  const sum = (f: (r: FeeRow) => number) => invoices.reduce((n, r) => n + f(r), 0)
  return {
    attendance: { present, absent, late, marked, pctPresent: marked === 0 ? null : Math.round((present / marked) * 100) },
    fees: {
      rows: invoices,
      totalAmount: sum((r) => Number(r.amount)),
      totalPaid: sum((r) => Number(r.paid)),
      totalBalance: sum((r) => Number(r.balance)),
    },
  }
}
```

- [ ] **Step 4: Run to confirm it passes**

Run: `npm run test:unit`
Expected: PASS — all unit tests.

- [ ] **Step 5: Commit**

```bash
git add lib/reports/student-report.ts tests/unit/student-report.test.ts
git commit -m "feat: student report model helper (unit-tested)"
```

---

## Task 5: `student-report` Edge Function (pdf-lib)

**Files:**
- Create: `supabase/functions/student-report/index.ts`

- [ ] **Step 1: Write the function**

`supabase/functions/student-report/index.ts`:
```ts
// Supabase Edge Function (Deno). Renders a student's report PDF, authorized by RLS (reads as caller).
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { PDFDocument, StandardFonts, rgb } from 'npm:pdf-lib@1.17.1'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const { student_id } = await req.json()
    if (!student_id) return j({ error: 'student_id required' }, 400)

    const url = Deno.env.get('SUPABASE_URL')!
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!
    const db = createClient(url, anon, { global: { headers: { Authorization: authHeader } } })

    // Authorization IS RLS: if the caller can't read the student, deny.
    const { data: student } = await db.from('students')
      .select('id, name, roll_no').eq('id', student_id).maybeSingle()
    if (!student) return j({ error: 'forbidden' }, 403)

    const { data: recs } = await db.from('attendance_records').select('status').eq('student_id', student_id)
    const { data: fees } = await db.from('fee_invoice_balances')
      .select('title, amount, paid, balance, status').eq('student_id', student_id)

    const present = (recs ?? []).filter((r: any) => r.status === 'present').length
    const absent = (recs ?? []).filter((r: any) => r.status === 'absent').length
    const late = (recs ?? []).filter((r: any) => r.status === 'late').length
    const marked = present + absent + late
    const pct = marked === 0 ? '—' : Math.round((present / marked) * 100) + '%'
    const totalBal = (fees ?? []).reduce((n: number, r: any) => n + Number(r.balance), 0)

    const pdf = await PDFDocument.create()
    const page = pdf.addPage([595, 842]) // A4
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
    let y = 800
    const line = (t: string, f = font, size = 11) => { page.drawText(t, { x: 50, y, size, font: f, color: rgb(0, 0, 0) }); y -= size + 8 }

    line('Student Report', bold, 18)
    line(`Student: ${student.name}${student.roll_no ? ` (Roll ${student.roll_no})` : ''}`)
    y -= 6
    line('Attendance', bold, 13)
    line(`Present: ${present}   Absent: ${absent}   Late: ${late}   % Present: ${pct}`)
    y -= 6
    line('Fees', bold, 13)
    for (const r of fees ?? []) {
      line(`${(r as any).title ?? 'Invoice'} — amount ${Number((r as any).amount).toFixed(2)}, paid ${Number((r as any).paid).toFixed(2)}, balance ${Number((r as any).balance).toFixed(2)} (${(r as any).status})`)
    }
    line(`Total outstanding: ${totalBal.toFixed(2)}`, bold)

    const bytes = await pdf.save()
    return new Response(bytes, {
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="report-${student_id}.pdf"` },
    })
  } catch (e: any) {
    return j({ error: String(e?.message ?? e) }, 500)
  }
})

function j(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}
```

- [ ] **Step 2: Serve locally and smoke-check it BOOTS**

Run (background): `npx supabase functions serve student-report --no-verify-jwt`
Then:
```bash
curl -s -o /dev/null -w "%{http_code}" -X POST http://127.0.0.1:54321/functions/v1/student-report -H "Content-Type: application/json" -d "{}"
```
Expected: `400` (student_id required) — proves `npm:pdf-lib` + jsr supabase resolve and the function loads. If `npm:pdf-lib@1.17.1` fails under Deno, try a nearby version or report BLOCKED with the exact error (do NOT stub the PDF).

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/student-report/index.ts
git commit -m "feat: student-report Edge Function (pdf-lib, RLS-authorized)"
```

---

## Task 6: Portal read views (parent/student)

**Files:**
- Create: `lib/portal/my-students.ts`, `app/dashboard/me/attendance/page.tsx`, `app/dashboard/me/fees/page.tsx`, `app/dashboard/me/student-switcher.tsx`
- Modify: `app/dashboard/page.tsx`

- [ ] **Step 1: Resolve the portal user's students**

`lib/portal/my-students.ts`:
```ts
import { createClient } from '@/lib/supabase/server'

export type MyStudent = { id: string; name: string; roll_no: string | null }

/** Students the current portal user may view: a student sees themselves; a parent sees linked children.
 *  RLS-scoped — `students` SELECT already restricts to is_my_student for portal roles. */
export async function resolveMyStudents(): Promise<MyStudent[]> {
  const supabase = await createClient()
  const { data } = await supabase.from('students').select('id, name, roll_no').order('name')
  return (data ?? []) as MyStudent[]
}
```
(For portal roles, `students` SELECT returns only their own/child rows, so this is exactly the accessible set. Admin/teacher would get more, but the portal pages are reached by parent/student.)

- [ ] **Step 2: Child selector (client)**

`app/dashboard/me/student-switcher.tsx`:
```tsx
'use client'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import type { MyStudent } from '@/lib/portal/my-students'

export function StudentSwitcher({ students, current }: { students: MyStudent[]; current: string }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams()
  if (students.length <= 1) return null
  return (
    <p>
      Child:{' '}
      <select value={current} onChange={(e) => {
        const params = new URLSearchParams(sp.toString()); params.set('studentId', e.target.value)
        router.push(`${pathname}?${params.toString()}`)
      }}>
        {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </p>
  )
}
```

- [ ] **Step 3: Portal attendance page**

`app/dashboard/me/attendance/page.tsx`:
```tsx
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveMyStudents } from '@/lib/portal/my-students'
import { StudentSwitcher } from '../student-switcher'
import { buildConsolidated, type Sess, type Rec, type Stu } from '@/lib/attendance/summary'

export default async function MyAttendancePage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  await requireProfile()
  const { studentId } = await searchParams
  const mine = await resolveMyStudents()
  if (mine.length === 0) return <section><h1>Attendance</h1><p>No student linked to your account.</p></section>
  const current = mine.find((s) => s.id === studentId) ?? mine[0]

  const supabase = await createClient()
  const { data: recs } = await supabase
    .from('attendance_records').select('session_id, student_id, status').eq('student_id', current.id)
  const sessionIds = [...new Set((recs ?? []).map((r: any) => r.session_id))]
  let sessions: Sess[] = []
  if (sessionIds.length) {
    const { data: ss } = await supabase.from('attendance_sessions').select('id, date').in('id', sessionIds)
    sessions = (ss ?? []) as Sess[]
  }
  const rows = buildConsolidated(sessions, (recs ?? []) as Rec[], [{ id: current.id, name: current.name }] as Stu[])
  const r = rows[0]

  return (
    <section>
      <h1>Attendance — {current.name}</h1>
      <StudentSwitcher students={mine} current={current.id} />
      <p>Present: {r.present} · Absent: {r.absent} · Late: {r.late} · % Present: {r.pctPresent === null ? '—' : `${r.pctPresent}%`}</p>
    </section>
  )
}
```

- [ ] **Step 4: Portal fees page**

`app/dashboard/me/fees/page.tsx`:
```tsx
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { resolveMyStudents } from '@/lib/portal/my-students'
import { StudentSwitcher } from '../student-switcher'
import { formatMoney } from '@/lib/fees/status'
import { DownloadReport } from '../../download-report'

export default async function MyFeesPage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  await requireProfile()
  const { studentId } = await searchParams
  const mine = await resolveMyStudents()
  if (mine.length === 0) return <section><h1>Fees</h1><p>No student linked to your account.</p></section>
  const current = mine.find((s) => s.id === studentId) ?? mine[0]

  const supabase = await createClient()
  const { data: bals } = await supabase
    .from('fee_invoice_balances').select('invoice_id, title, amount, paid, balance, status, overdue')
    .eq('student_id', current.id)

  return (
    <section>
      <h1>Fees — {current.name}</h1>
      <StudentSwitcher students={mine} current={current.id} />
      <DownloadReport studentId={current.id} />
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th align="left">Invoice</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
        <tbody>
          {(bals ?? []).map((b: any) => (
            <tr key={b.invoice_id} style={{ borderTop: '1px solid #eee' }}>
              <td>{b.title ?? '—'}</td><td align="center">{formatMoney(Number(b.amount))}</td>
              <td align="center">{formatMoney(Number(b.paid))}</td><td align="center">{formatMoney(Number(b.balance))}</td>
              <td align="center" style={{ color: b.overdue ? 'crimson' : undefined }}>{b.status}{b.overdue ? ' (overdue)' : ''}</td>
            </tr>
          ))}
          {(bals ?? []).length === 0 && <tr><td colSpan={5} style={{ color: '#666' }}>No invoices.</td></tr>}
        </tbody>
      </table>
    </section>
  )
}
```

- [ ] **Step 5: Portal links on the dashboard**

In `app/dashboard/page.tsx`, for parent/student add portal links:
```tsx
      {(profile.role === 'parent' || profile.role === 'student') && (
        <>
          <p><a href="/dashboard/me/attendance">→ Attendance</a></p>
          <p><a href="/dashboard/me/fees">→ Fees</a></p>
          <p><a href="/dashboard/notices">→ Notices</a></p>
        </>
      )}
```

- [ ] **Step 6: Build**

Run: `npm run build`
Expected: success.

- [ ] **Step 7: Commit**

```bash
git add lib/portal/my-students.ts "app/dashboard/me/attendance/page.tsx" "app/dashboard/me/fees/page.tsx" app/dashboard/me/student-switcher.tsx app/dashboard/page.tsx
git commit -m "feat: parent/student portal read views (attendance, fees) + child switcher"
```

---

## Task 7: Download-report button

**Files:**
- Create: `app/dashboard/download-report.tsx`

- [ ] **Step 1: Client component that invokes the function and downloads the blob**

`app/dashboard/download-report.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function DownloadReport({ studentId }: { studentId: string }) {
  const supabase = createClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function download() {
    setBusy(true); setError(null)
    const { data, error } = await supabase.functions.invoke('student-report', { body: { student_id: studentId } })
    setBusy(false)
    if (error) { setError(error.message); return }
    // data is a Blob (application/pdf)
    const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: 'application/pdf' })
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href; a.download = `student-report.pdf`; document.body.appendChild(a); a.click()
    a.remove(); URL.revokeObjectURL(href)
  }

  return (
    <p>
      <button onClick={download} disabled={busy}>{busy ? 'Generating…' : 'Download report (PDF)'}</button>{' '}
      {error && <span role="alert" style={{ color: 'crimson' }}>{error}</span>}
    </p>
  )
}
```
(Used by the portal fees page already; also add `<DownloadReport studentId={s.id} />` to the admin students page rows if desired — optional.)

- [ ] **Step 2: Build**

Run: `npm run build`
Expected: success.

- [ ] **Step 3: Commit**

```bash
git add app/dashboard/download-report.tsx
git commit -m "feat: download student report (invoke student-report, save PDF blob)"
```

---

## Task 8: E2E — admin provisions a student login → student logs in → portal + report

**Files:**
- Create: `tests/e2e/portal.spec.ts`

- [ ] **Step 1: Write the e2e test**

This is the first **two-user** flow: an admin signs up, creates a batch + student, **provisions a student login**, then the test switches identity (clears cookies) and signs in as the provisioned student via OTP, and verifies the portal shows the student and a report downloads.

`tests/e2e/portal.spec.ts`:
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
async function loginViaOtp(page: any, email: string) {
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByPlaceholder('6-digit code').fill(await latestOtp(email))
  await page.getByRole('button', { name: 'Verify' }).click()
}

test('admin provisions a student login; student signs in and sees their portal + report', async ({ page, context }) => {
  test.setTimeout(120_000)
  const adminEmail = `padmin_${Date.now()}@test.dev`
  const studentEmail = `pstud_${Date.now()}@test.dev`

  // Admin onboarding + roster
  await loginViaOtp(page, adminEmail)
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Portal E2E')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })
  await page.goto('/dashboard/batches')
  await page.getByPlaceholder('Batch name').fill('Sec A')
  await page.getByRole('button', { name: 'Add batch' }).click()
  await page.getByRole('link', { name: /Sec A/ }).click()
  await page.getByPlaceholder('Student name').fill('Riya')
  await page.getByPlaceholder('Roll no').fill('1')
  await page.getByRole('button', { name: 'Add student' }).click()
  await expect(page.getByText('Riya')).toBeVisible({ timeout: 10000 })

  // Provision a STUDENT login for Riya
  await page.goto('/dashboard/students')
  await expect(page.getByText('Riya')).toBeVisible({ timeout: 10000 })
  await page.getByRole('button', { name: 'Add login' }).first().click()
  await page.getByPlaceholder('email').fill(studentEmail)
  await page.getByPlaceholder('name').fill('Riya')
  // role defaults to 'student'
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByText(/Login created for/)).toBeVisible({ timeout: 15000 })

  // Switch identity: clear cookies, sign in as the student
  await context.clearCookies()
  await loginViaOtp(page, studentEmail)
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  // Student portal shows their own attendance page with their name
  await page.goto('/dashboard/me/attendance')
  await expect(page.getByRole('heading', { name: /Attendance — Riya/ })).toBeVisible({ timeout: 10000 })

  // Student is NOT an admin: /dashboard/students redirects away
  await page.goto('/dashboard/students')
  await expect(page).not.toHaveURL(/\/dashboard\/students/, { timeout: 10000 })

  // Download a report (PDF) from the fees page
  await page.goto('/dashboard/me/fees')
  await expect(page.getByRole('heading', { name: /Fees — Riya/ })).toBeVisible({ timeout: 10000 })
  // (Report download requires `supabase functions serve student-report`; assert the button exists.)
  await expect(page.getByRole('button', { name: /Download report/ })).toBeVisible()
})
```

- [ ] **Step 2: Run the e2e**

Run: `npm run test:e2e`
Expected: PASS — all specs. Notes:
- The provisioned student logs in via OTP (the account was created with `email_confirm: true`).
- Identity switch via `context.clearCookies()` then a fresh OTP login.
- The Download-report **button presence** is asserted (a real PDF download needs `supabase functions serve student-report`; full delivery is covered by the function smoke test + manual). If you also serve the function during the test, you may assert a download event.
- Use the click-and-verify retry pattern for any hydration-racy clicks (see `attendance.spec.ts`). Provisioning via the Server Action takes a moment (creates an auth user) — keep the 15s timeout on the "Login created" message.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/portal.spec.ts
git commit -m "test(e2e): admin provisions student login -> student portal + report button"
```

---

## Definition of Done (Phase 5)

- [ ] `npm run test:db` green: portal schema, **portal read RLS isolation** (student/parent see only own/child; no writes; cross-student & cross-tenant zero; admin/teacher unchanged) — on top of Phase 0–4 suites.
- [ ] `npm run test:unit` green (incl. `buildReportModel`).
- [ ] `npm run test:e2e` passes the two-user flow (admin provisions → student logs in → portal shows own data → not-admin redirect → report button present).
- [ ] `npm run build` succeeds; `student-report` boots under `functions serve` (400 on missing student_id).
- [ ] Admin can provision parent/student logins (idempotent by email, siblings supported); provisioned users sign in via OTP and see only their own/child's data, read-only.
- [ ] **Manual** (documented): with `supabase functions serve student-report` running, the Download-report button yields a valid PDF.

## Notes / Reuse

- Migrations `0020-0021`, pgTAP tests `0018-0019`. 2nd Edge Function (`student-report`) follows `send-push`'s layout; `tsconfig.json` already excludes `supabase/`.
- `is_my_student` joins the `SECURITY DEFINER` ownership-helper family; the SELECT-policy extension ADDS the portal OR-branch and leaves all write policies (and teacher/admin/cross-tenant behavior) untouched — prior isolation tests must still pass.
- `buildReportModel` (lib) is the unit-tested mirror of the Edge Function's inline assembly (Deno can't import `@/lib`), as with Phase 4's `partitionResults`.
- **Provisioning closes the single-member-institute gap** (the invite flow) and enables the two-user e2e.
- **V1 COMPLETE** after this phase. Post-V1 follow-ups remain: generalize `send-push` for absence/fee-due push to parents; CI e2e; `next lint`; `middleware→proxy`; SW cache; `xlsx` advisory; cross-tenant FK same-tenant checks; report richness; self-service join.
- **Deferred (Phase 5 adversarial review, not blocking):** `batch_teachers_select` is institute-wide-readable (a Phase 1 choice so ownership is computable), so portal users (and any member) can enumerate batch→teacher mappings — org-structure metadata only, no student PII. Tighten later if undesirable, carefully (ownership helpers rely on reading it). `fee_payments` portal isolation is verified live but not directly asserted in pgTAP (covered indirectly via `fee_invoices` + `is_my_invoice`); add a direct assertion if desired.
```
