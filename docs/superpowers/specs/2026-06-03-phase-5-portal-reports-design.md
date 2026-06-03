# MyClass Online — Phase 5 (Portal + Reports) Design Spec

**Date:** 2026-06-03
**Status:** Approved (design phase)
**Builds on:** Phases 0–4, product spec `2026-06-02-myclass-online-design.md`. **Final V1 phase.**

## Summary

Phase 5 gives **parents and students their own logins** and a **read-only portal** to see their (or
their child's) attendance, fees, and notices, plus a **downloadable PDF student report**
(attendance summary + fee ledger). Admins **provision** parent/student accounts directly (service
role), linking them to a student record; the provisioned users sign in with normal email OTP. This
also closes the long-standing **single-member-institute gap** (provisioning is the invite flow).
Portal access is enforced by extending the existing RLS with an ownership helper; writes remain
admin/teacher-only.

## Decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Scope | One combined spec: accounts/linking + provisioning + portal read views + PDF report. |
| Account creation | **Admin provisions directly** via a Next.js **Server Action** using the service-role client (`lib/supabase/admin.ts`); find-or-create user by email (`email_confirm: true`); provisioned users log in via **email OTP**. |
| Parent ↔ student | A parent may link to **multiple** students (siblings); provisioning is **idempotent by email** (re-provision adds another link, reuses the existing user/profile). |
| Portal access | **Read-only** for `parent`/`student`. Enforced by extending SELECT RLS with `is_my_student()`. No portal writes. |
| Report | **Server-generated PDF** via a 2nd Edge Function `student-report` (Deno + `npm:pdf-lib`), authorized by RLS (reads as the caller). |

## Goals

- Admins create parent/student logins linked to a student; those users sign in via OTP.
- Parent/student portal: read-only views of their/child's attendance, fees, notices.
- Downloadable PDF student report (attendance summary + fee ledger).
- Strict isolation: a portal user reads only their own/child's data; no cross-student or cross-tenant
  access; portal roles cannot write. Proven by tests.

## Non-Goals (Phase 5)

- Self-service signup/join-by-code for parents/students (admin provisions in V1).
- Parent/student editing any data (read-only portal).
- Absence/fee-due push to parents (the events were deferred in Phase 4; can be added later by
  generalizing `send-push` now that parents have accounts — noted, not built here).
- Exams/marksheets, timetable, homework, messaging (post-V1 milestones).
- Bulk account provisioning / CSV of parents (one-at-a-time UI in V1).

## Data Model

- **`students.profile_id`** — add column `uuid references public.profiles(id) on delete set null`
  (nullable; the student's own login). Add a partial unique index `(profile_id) where profile_id is
  not null` so one login maps to at most one student.
- **`parent_links`** — `id`, `institute_id` (default `jwt_institute_id()`, FK cascade),
  `parent_profile_id` (→ profiles, cascade), `student_id` (→ students, cascade),
  `created_at`; unique `(parent_profile_id, student_id)`. Indexes on both FKs.

## Account Provisioning (Server Action `provisionMember`)

`app/dashboard/.../actions.ts` (`'use server'`). Input: `{ email, full_name, role: 'parent'|'student',
student_id }`. Steps:
1. `requireProfile()` via the RLS server client; **reject unless caller role is `admin`**.
2. Resolve the target `student_id` belongs to the caller's institute (RLS read).
3. With the **service-role** admin client (`createAdminClient()`):
   - Find-or-create the auth user by email (`auth.admin.createUser({ email, email_confirm: true })`;
     if it already exists, look it up).
   - Upsert `profiles` (id = user id, institute_id = caller's, role, full_name, phone) — for an
     existing user, do not change their institute/role silently; if they already belong to a
     **different** institute, abort with an error (a user belongs to one institute in V1).
   - Link: role `student` → set `students.profile_id = user.id` (fail if that student already has a
     different login); role `parent` → upsert a `parent_links` row.
4. Return a result for the UI (created/linked + the email to share). The user signs in later via OTP.

Provisioning is **admin-only** and **idempotent by email** (re-running for a parent adds another
child link without creating a duplicate user). All privileged writes happen via the service-role
client inside this trusted, role-checked action — never from the browser.

## RLS — Portal Read Access

New helper **`is_my_student(p_student uuid) returns boolean`** — `SECURITY DEFINER`, `stable`,
`set search_path = ''`: true if `students.profile_id = auth.uid()` for `p_student`, OR a
`parent_links` row ties `auth.uid()` to `p_student`. Granted to `authenticated`.

Extend existing **SELECT** policies (add `OR public.is_my_student(...)` to the role branch):
- **`students`** SELECT: `... OR is_my_student(id)`.
- **`attendance_records`** SELECT: `... OR is_my_student(student_id)`.
- **`attendance_sessions`** SELECT: `... OR exists(select 1 from attendance_records r where
  r.session_id = id and public.is_my_student(r.student_id))` (so the portal can show the session date
  for the student's records). A `SECURITY DEFINER` helper `session_has_my_student(session_id)` keeps
  this recursion-safe.
- **`fee_invoices`** SELECT: `... OR is_my_student(student_id)`.
- **`fee_payments`** SELECT: `... OR is_my_student((select student_id from fee_invoices i where
  i.id = invoice_id))` — via a `SECURITY DEFINER` helper `is_my_invoice(invoice_id)`.
- **`parent_links`** SELECT: institute member reads rows where `parent_profile_id = auth.uid()`
  (a parent sees their own links) OR admin (manage). INSERT/DELETE admin-only (provisioning).
- **`notices`**: already `institute_id = jwt_institute_id()` for any member — parents/students inherit.

**Writes unchanged:** all INSERT/UPDATE/DELETE policies keep their admin/teacher rules; portal roles
get **no** write access. `fee_invoice_balances` view already `security_invoker`, so it inherits the
extended `fee_invoices` SELECT automatically.

**Isolation test gate:** a student reads only their own student/attendance/fees; a parent reads only
their linked child(ren)'s; neither reads another student's data nor any other tenant's; a portal user
cannot INSERT/UPDATE/DELETE attendance/fees/notices/students; admin/teacher access is unchanged.

## Reports — `student-report` Edge Function

`supabase/functions/student-report/index.ts` (Deno + `npm:pdf-lib`). Invoked
`supabase.functions.invoke('student-report', { body: { student_id } })` with the caller's JWT.
- Create an RLS-scoped client with the caller's `Authorization`. Read the student, their
  `attendance_records` (+ session dates), and `fee_invoice_balances` rows. **If the student read
  returns nothing, return 403** (RLS is the authorization — admin/teacher/parent/student-self all
  pass via the extended policies; anyone else gets nothing).
- Compute the attendance summary (P/A/L counts + % present) and the fee ledger (per invoice:
  amount/paid/balance/status, plus totals). Render a one-page PDF with `pdf-lib` (institute + student
  header, attendance section, fees table). Return the bytes with `Content-Type: application/pdf`.
- A pure helper module (`buildReportModel`) assembling the summary/ledger from raw rows is
  unit-tested; the pdf-lib drawing is integration/smoke-checked.
- UI: a **"Download report"** button (on the student's roster row for admin/teacher, and on the
  portal for parent/student) calls the function and triggers a browser download of the returned blob.

## UI

- **Portal dashboard** (`/dashboard` already role-aware): for `parent`/`student`, show a portal
  landing. Parent: a **child selector** (from `parent_links`); student: themselves.
- **Portal pages** (read-only): `/dashboard/me/attendance`, `/dashboard/me/fees` (and notices via the
  existing `/dashboard/notices`). Reuse `buildConsolidated` and `fee_invoice_balances` +
  `deriveInvoiceStatus`. A `studentId` query param selects the child for parents.
- **Admin provisioning UI:** on the batch roster (or a student detail), an **"Add login"** control to
  provision a student's own login and/or a parent login (email + name) → calls `provisionMember`.
- **Download report** button wherever a student is shown to an authorized user.

## Testing

- **pgTAP schema:** `students.profile_id` + its partial unique, `parent_links` table/uniques/cascades,
  `is_my_student` / `is_my_invoice` / `session_has_my_student` helpers exist.
- **pgTAP RLS isolation (priority):** seed an institute with two students S1/S2, a student-login for
  S1, a parent linked to S1; assert the S1-student and the S1-parent read S1's student row, attendance,
  and fee invoices but **not** S2's; assert they **cannot** write (insert attendance/fee/notice →
  denied); cross-tenant still zero; admin/teacher unchanged.
- **Unit:** `buildReportModel` (attendance summary + fee ledger assembly from raw rows; edge cases:
  no records, partial fees).
- **Edge Function:** `student-report` boots and returns `application/pdf` (non-empty) for an
  authorized caller; 403 when the student isn't accessible.
- **E2E (two-user, finally unblocked):** admin provisions a **student login** for an enrolled student
  → that student signs in via OTP → sees their own attendance/fees, cannot navigate to another
  student's data → downloads a report (a PDF response is received). Also: a parent provisioned for the
  same student sees the child's data.

## Reuse / Notes

- New migration(s) continue at `0020+`; pgTAP tests at `0018+`. `student-report` is the 2nd Edge
  Function, following the `send-push` layout/secrets pattern; `tsconfig.json` already excludes
  `supabase/`.
- `is_my_student` joins the family of ownership helpers (`teacher_owns_batch`,
  `teacher_can_access_student`, …) — all `SECURITY DEFINER`, recursion-safe.
- Provisioning is the **invite flow** the prior phases flagged as missing; it also enables real
  multi-member institutes and the two-user e2e.
- Now that parents have accounts, **generalizing `send-push` for absence/fee-due** push to parents is
  a clean follow-up (deferred from Phase 4) — not built here.

## Open Questions / Deferred

- Self-service join-by-code; bulk provisioning; parent/student profile self-edit — deferred.
- Report richness (logo, term ranges, per-subject breakdown) — V1 is a single summary page.
- A user belonging to multiple institutes — V1 assumes one institute per user (provisioning aborts on
  cross-institute reuse).
- Absence/fee-due push to parents — deferred (infra now ready).
