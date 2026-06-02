# MyClass Online — Design Spec

**Date:** 2026-06-02
**Status:** Approved (design phase)
**Author:** brainstormed with Claude

## Summary

A multi-tenant coaching-institute management **PWA**, inspired by the offline Android app
*MyClass* (`com.vklnpandey.myclass`). The original is a single-teacher, fully-offline tool for
managing classes, students, and attendance, with Excel import/export and tap-to-call. This
rebuild keeps that core and adds **online connectivity**: cloud data, multiple roles, a
parent/student portal, fees, notices, push notifications, and downloadable reports — delivered
as a SaaS where many institutes sign up independently with fully isolated data.

## Decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Audience | Whole institute / coaching center (admin, teachers, parents, students) |
| Builder | Experienced dev — architecture chosen on merit |
| Platform | **Web-first PWA**, all roles in one responsive app |
| Tenancy | **Multi-tenant SaaS** — each institute fully isolated |
| Stack | **Next.js (App Router) + Supabase** (Postgres, Auth, Storage, Realtime, Edge Functions) |
| Offline | Installable PWA + cached reads in V1; offline-write-with-sync is a **later phase** |

## Goals

- Recreate the original's core value: batches, student roster, attendance, Excel import/export,
  tap-to-call parents.
- Add online value: cloud sync/backup, role-based access, parent/student self-service portal.
- Ship fees & payments tracking, notices, push notifications, and downloadable student reports
  in the first version.
- Enforce hard tenant isolation suitable for a real SaaS.

## Non-Goals (V1)

- Offline attendance-taking with conflict-resolving sync (later phase).
- Online payment gateway / settlement (fees are *tracked*; gateway is a later sub-phase).
- WhatsApp / SMS channels (Web Push only in V1).
- Exams/marks, timetable, homework, in-app chat (later milestones).
- Native iOS/Android builds (PWA only).

## Architecture

```
┌─────────────────────────────────────────────────┐
│  Next.js (App Router) — PWA on Vercel              │
│  • Role-aware UI: Admin / Teacher / Parent / Student│
│  • Service worker: installable, cached reads,       │
│    Web Push receiver                                │
└───────────────┬─────────────────────────────────────┘
                │  Supabase JS (authenticated, RLS-scoped)
┌───────────────▼─────────────────────────────────────┐
│  Supabase                                             │
│  • Postgres + Row-Level Security (tenant + role)      │
│  • Auth (email / phone OTP)                            │
│  • Storage (receipts, generated PDF reports)           │
│  • Realtime (live notices / attendance)                │
│  • Edge Functions: send push, generate PDF             │
└────────────────────────────────────────────────────────┘
```

**Tenant = institute.** Every domain row carries `institute_id`. **RLS policies enforce
isolation at the database layer**, so a bug in app code cannot leak data across institutes.
This is the foundational invariant of the system.

## Data Model (core tables)

All domain tables include `institute_id` (FK → `institutes.id`) and standard
`created_at` / `updated_at`.

- **`institutes`** — tenant root: `name`, `plan`, `settings` (jsonb).
- **`profiles`** — 1:1 with `auth.users`; `institute_id`, `role`
  (`admin` | `teacher` | `parent` | `student`), `full_name`, `phone`.
- **`batches`** — `name`, `subject`, `schedule` (jsonb/text), `institute_id`.
- **`students`** — `name`, `roll_no`, `parent_name`, `parent_phone`, `father_phone`,
  `mother_phone`; optional `profile_id` linking a portal login.
- **`enrollments`** — `student_id` ↔ `batch_id` (many-to-many; a student may be in several
  batches).
- **`attendance_sessions`** — `batch_id`, `date`, `taken_by` (profile).
- **`attendance_records`** — `session_id`, `student_id`, `status`
  (`present` | `absent` | `late`), `note`.
- **`fee_plans`** — `name`, `amount`, `period` (e.g. monthly/one-time).
- **`fee_invoices`** — `student_id`, `plan_id`, `amount`, `due_date`,
  `status` (`pending` | `paid` | `overdue` | `partial`).
- **`fee_payments`** — `invoice_id`, `amount`, `method`, `receipt_no`, `paid_at`,
  `recorded_by`.
- **`notices`** — `title`, `body`, `audience` (`institute` | `batch`), `batch_id` (nullable),
  `created_by`.
- **`notice_reads`** — `notice_id`, `profile_id`, `read_at`.
- **`push_subscriptions`** — `profile_id`, `endpoint`, `keys` (jsonb).

## Auth & Access Control

- **Supabase Auth** with email or phone OTP (phone suits the Indian coaching context).
- On signup/invite, a Postgres trigger (or auth hook) stamps `institute_id` + `role` into the
  user's JWT custom claims.
- **Every table has RLS policies** keyed on `auth.jwt() ->> 'institute_id'` and role:
  - Admin: full CRUD within their institute.
  - Teacher: manage batches/students/attendance/fees they're responsible for, within institute.
  - Parent: read-only on *their own child's* attendance/fees/notices.
  - Student: read-only on their own data + institute/batch notices.
- **Onboarding flow:** admin signs up → creates institute → invites teachers; admins/teachers
  create students and invite parents/students to the portal.

## Feature Modules & Phasing

V1 is decomposed into independently shippable phases. Each phase gets its own implementation
plan (and may get its own focused spec if it grows).

| Phase | Delivers |
|---|---|
| **0 · Foundation** | Project scaffold, Supabase setup, schema + **RLS**, auth, institute onboarding, roles, PWA shell + installability |
| **1 · Roster** | Batches CRUD, student CRUD, **Excel import (XLS template) / export** |
| **2 · Attendance** | Take / edit / view attendance, consolidated per-batch view, register export, tap-to-call parent |
| **3 · Fees** | Fee plans, invoices, dues tracking, record payments, receipts |
| **4 · Notices + Push** | Post notices (institute/batch scope), Web Push (VAPID) on absence / notice / fee-due |
| **5 · Portal + Reports** | Parent/student read views + downloadable **student PDF report** (attendance summary + fee ledger) |

## Notifications, Reports, Excel

- **Push:** Web Push via service worker + VAPID keys. A Supabase Edge Function fires on domain
  events (absence marked, notice posted, fee due) and pushes to subscribed endpoints.
  WhatsApp/SMS deferred.
- **Reports:** server-side PDF via `@react-pdf/renderer` in an Edge Function → written to a
  **private Storage bucket** → delivered as a short-lived signed download URL.
- **Excel:** SheetJS (`xlsx`) for client-side import (download XLS template, edit on PC, import
  → validated bulk insert) and attendance-register export — matching the original's workflow.

## Offline Strategy

- **V1:** PWA is installable; read views (roster, attendance history, notices, fees) are cached
  via the service worker for fast/offline *viewing*; **writes require connectivity**.
- **Later phase:** offline attendance-taking with a local queue and conflict-resolving sync.
  Explicitly out of V1 scope due to sync/conflict complexity.

## Testing Strategy

- **RLS policy tests are the top priority** — automated tests proving institute A can never
  read or write institute B's data, and that each role's boundaries hold. These run in CI and
  gate every schema change.
- Unit tests for fee math (invoice status transitions, partial payments) and attendance
  aggregation (consolidated counts/percentages).
- Playwright e2e for critical flows: take attendance, record a payment, parent views/downloads
  a child's report.

## Open Questions / Future Milestones

- Online payment gateway (Razorpay/Stripe) for fees.
- WhatsApp/SMS notification channels.
- Offline write + sync.
- **Exams & Marksheets** (its own future phase, shares Phase 5's PDF tech): create a reusable
  **marksheet template** (subjects/components with max marks), enter each student's marks against it
  per batch/exam, and generate a per-student marksheet/report card (total, %, grade). Reuses the
  `teacher_owns_batch` ownership model. — requested 2026-06-03.
- Report cards, timetable, homework, in-app messaging.
- Super-admin / platform-owner console for managing tenants and billing.
