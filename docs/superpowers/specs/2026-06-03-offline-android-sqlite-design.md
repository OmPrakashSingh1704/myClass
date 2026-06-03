# MyClass Offline (Android) — Design Spec

**Date:** 2026-06-03
**Status:** Approved (design phase)
**Supersedes direction of:** the online SaaS (`2026-06-02-myclass-online-design.md`). The online app is
**paused, not deleted** — it stays committed on its branches and is recoverable.

## Summary

Re-platform MyClass from an online multi-tenant SaaS (Next.js + Supabase) into a **fully offline,
single-user Android app**: a **Capacitor**-wrapped **Vite + React + TypeScript** SPA with an
**on-device SQLite** database. No server, no network, no auth, no multi-tenancy. One teacher/admin
owns the device (like the original `com.vklnpandey.myclass`). Reuses the existing shadcn/Tailwind UI
and pure business-logic helpers; reimplements the data/storage/PDF layers locally.

## Locked decisions

| Decision | Choice |
|---|---|
| Packaging | **Capacitor** → native Android APK. Dev in the browser; build APK with Android Studio. |
| Frontend | **Vite + React + TS SPA**, React Router. (Not Next.js — server components can't run offline.) |
| Database | **on-device SQLite** via `@capacitor-community/sqlite` (wa-sqlite web impl in dev, native on device). |
| Users | **Single user, no login.** No auth, no roles, no RLS, no `institute_id`. |
| Online app | **Pivot to offline only** — online SaaS paused, kept on its branches. |
| Photos | Capacitor **Filesystem** (resize-to-JPEG before save; logic reused). |
| PDFs | **pdf-lib** client-side (marksheet, student report). |
| Excel | **SheetJS** client-side (import/export). |

## Architecture

- **`mobile/`** — a new, self-contained Vite app in the repo (its own `package.json`). The Next.js app
  is untouched. Reusable code is **copied** into `mobile/` (no monorepo tooling for now):
  shadcn `components/ui/*`, Tailwind theme, and pure helpers (`buildMarksheet`/`gradeFor`,
  `deriveInvoiceStatus`/`formatMoney`, `buildConsolidated`, Excel utils, report model, photo-resize).
- **Data layer** (`mobile/src/db/`): a thin SQLite wrapper + a **migration runner** (versioned schema
  applied on app start) + **repositories** per domain (batches, students, attendance, fees, exams).
  Every former Supabase query/RPC becomes a typed repository function; business rules
  (overpay guard, receipt numbering, marks snapshot, attendance reconcile, idempotent invoice
  generation) are reimplemented in TS and **unit-tested**.
- **No auth**: first run seeds a `settings` row (institute name, teacher name) editable in Settings,
  used only for report/marksheet headers.
- **Routing**: React Router; an app shell (sidebar/topbar) mirroring the current dashboard layout,
  minus role logic and sign-out.

## Data model (SQLite)

Mirrors today's tables **minus** `institute_id`, `profiles`, auth, RLS. UUIDs as `text` (generated
client-side). Tables: `settings` (single row), `batches`, `students` (`photo_path` → local file uri),
`enrollments`, `attendance_sessions`, `attendance_records`, `fee_plans`, `fee_invoices`,
`fee_payments`, `marksheet_templates`, `template_subjects`, `exams`, `exam_subjects`, `marks`.
Constraints enforced in SQLite where possible (unique, checks, FKs with `on delete cascade`,
`pragma foreign_keys = on`); the rest in the repository layer.

## Feature scope (V1 = parity with current online features, offline)

- **Batches & roster**: CRUD batches, students (name/roll/parent/phones/photo), enroll/unenroll, Excel import/export.
- **Attendance**: take/edit per batch+date (present/absent/late), consolidated stats, wide-matrix Excel register.
- **Fees**: plans, generate invoices per batch (idempotent), record partial payments with sequential receipts, printable/PDF receipt.
- **Exams & marksheets**: reusable templates, exams (subject snapshot), marks grid, per-student marksheet PDF (with photo).
- **Reports**: per-student PDF (attendance summary + fee ledger), with photo.
- **Settings**: institute/teacher name; (later) backup/restore the SQLite file.

## Non-goals (V1)

Multi-device sync, cloud backup, auth/PIN, multi-user, parent/student portals, push notifications
(all were online concepts). A local **PIN lock** and **DB export/import (backup)** are likely fast-follows.

## Reuse vs rebuild

- **Reuse:** shadcn UI, Tailwind theme, pure helpers, pdf-lib rendering, SheetJS, photo-resize.
- **Rebuild:** all data access (→ SQLite repos), RPC business logic (→ TS), auth (removed),
  storage (→ Filesystem), edge functions (→ client pdf-lib), page data fetching (server → client hooks).

## Phasing

- **A — Scaffold:** Vite+React+TS, Tailwind v4 + shadcn, Capacitor, SQLite plugin + web element,
  schema + migration runner, app shell/nav, Settings page, unit-test harness (Vitest). Runs in browser.
- **B — Roster + photos.**
- **C — Attendance** (+ consolidated + Excel).
- **D — Fees** (plans/invoices/payments/receipt).
- **E — Exams & marksheets** (templates/exams/marks/PDF).
- **F — Reports + Excel polish + APK build** (`cap add android`, Gradle/Android Studio APK).

Each phase ends with a runnable offline app and green unit tests for that phase's logic.

## Testing

- **Unit (Vitest):** all reimplemented business logic (marksheet, fees status + overpay, attendance
  reconcile, invoice idempotency, receipt numbering) + the pure helpers.
- **DB:** repository tests against an in-memory/temp SQLite (wa-sqlite in Node or better-sqlite3 for tests).
- **Manual/device:** APK smoke on a real Android device per phase F.
- (Heavy e2e like Playwright is deprioritized for the offline app; revisit if needed.)

## Open questions / deferred

- Backup/restore (export the `.db` file or JSON) — fast-follow.
- PIN lock — fast-follow.
- Cloud sync / re-introducing the online app as an optional backend — future milestone.
