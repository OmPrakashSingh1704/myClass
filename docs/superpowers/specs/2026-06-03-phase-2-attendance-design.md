# MyClass Online — Phase 2 (Attendance) Design Spec

**Date:** 2026-06-03
**Status:** Approved (design phase)
**Builds on:** Phase 0 Foundation, Phase 1 Roster (`2026-06-03-phase-1-roster-design.md`), product
spec `2026-06-02-myclass-online-design.md`.

## Summary

Phase 2 delivers **attendance**: a teacher (or admin) marks each batch's students present/absent/late
for a date, edits past days, sees a consolidated per-student summary, calls parents with one tap, and
exports a printable register to Excel. It reuses Phase 1's ownership model — teachers manage
attendance only for batches they own (`teacher_owns_batch`), admins for all in their institute — and
the established `SECURITY DEFINER` RPC pattern for the atomic write path.

## Decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Statuses | `present` / `absent` / `late` (Postgres enum, extensible later). |
| Session model | **One session per `(batch, date)`** (unique). Re-taking a date edits that session (upsert). |
| Marking default | **Default-to-unmarked.** A student has a status only when explicitly marked; an unmarked student has **no record** for that session (the absence of a record = unmarked, distinct from `absent`). |
| Persistence on unenroll | Attendance references the **session + student**, not the enrollment, so history **survives unenrolling** a student. Removed only if the student or batch is deleted (cascade). |
| Register export | **Wide matrix** (rows = students, columns = dates, cells = `P/A/L`/blank) + per-student totals. Export-only (no attendance import in V1). |
| Write path | One `SECURITY DEFINER` RPC `save_attendance` (atomic session upsert + per-record upsert/delete + ownership guard). |

## Goals

- Take and **edit** attendance per batch per date; only owners/admins; only for enrolled students.
- Consolidated per-student summary (P/A/L counts + % present) per batch.
- Tap-to-call parents (`tel:` links) from attendance and roster rows.
- Excel register export (wide matrix).
- Hard multi-tenant + teacher-ownership isolation, proven by tests.

## Non-Goals (Phase 2)

- Attendance **import** from Excel (export-only this phase).
- Fees (Phase 3), notices/push (Phase 4), portal/reports (Phase 5).
- Notifying parents on absence (that's Phase 4 push); Phase 2 only enables manual tap-to-call.
- Multiple sessions per day, biometric/QR check-in, geofencing.
- Attendance-percentage-based fee or eligibility rules.

## Data Model

Both tables include `institute_id` (FK → `institutes`, cascade, default `jwt_institute_id()`) and
`created_at`/`updated_at` with the shared `set_updated_at()` trigger.

- **`attendance_sessions`** — `id`, `institute_id`, `batch_id` (→ `batches`, cascade), `date` (date),
  `taken_by` (→ `profiles`, null on delete). **Unique `(batch_id, date)`**.
- **`attendance_records`** — `id`, `institute_id`, `session_id` (→ `attendance_sessions`, cascade),
  `student_id` (→ `students`, cascade), `status` enum `attendance_status` (`present|absent|late`),
  `note` (text, nullable). **Unique `(session_id, student_id)`**.
- New enum: `create type public.attendance_status as enum ('present','absent','late')`.
- Indexes: `attendance_sessions(batch_id)`, `attendance_records(session_id)`,
  `attendance_records(student_id)`.

A record exists only for an explicitly marked student. Unmarked = no row.

## RLS Model

Reuses `jwt_institute_id()`, `jwt_role()`, `teacher_owns_batch(uuid)` (all from Phase 0/1). A new
recursion-safe helper scopes records by their session's batch:

- **`teacher_owns_session(session uuid) returns boolean`** — `SECURITY DEFINER`, `stable`,
  `set search_path = ''`: true if the session's batch is owned by `auth.uid()` (joins
  `attendance_sessions` → `batch_teachers`). Granted to `authenticated`.

**`attendance_sessions`**
- SELECT/INSERT/UPDATE/DELETE: `institute_id = jwt_institute_id()` AND
  (`jwt_role()='admin'` OR `teacher_owns_batch(batch_id)`). (INSERT uses WITH CHECK; sessions are
  normally created via the RPC, but the policy permits direct in-institute owner writes.)

**`attendance_records`**
- SELECT/DELETE: `institute_id = jwt_institute_id()` AND
  (`jwt_role()='admin'` OR `teacher_owns_session(session_id)`).
- INSERT/UPDATE: the same, **plus** the student must be enrolled in the session's batch
  (`student_enrolled_in_session(session_id, student_id)`, a `SECURITY DEFINER` helper). This enforces
  the enrollment invariant at the RLS layer — not only inside `save_attendance` — so a direct table
  write cannot attach a non-enrolled (or cross-tenant) `student_id` to a session. (Defense-in-depth
  raised in adversarial review; the RLS must not be weaker than the RPC's documented contract.)

**Isolation test matrix (gate):** cross-tenant (institute A vs B, both tables) + teacher-vs-teacher
(T1 owns batch X, T2 owns batch Y; T1 cannot read/modify Y's sessions or records) + admin sees all.

## RPC

- **`save_attendance(p_batch_id uuid, p_date date, p_records jsonb) returns jsonb`**,
  `SECURITY DEFINER`, `set search_path = public`. Guards: caller authenticated with a profile; the
  batch is in the caller's institute; caller is an admin OR a teacher assigned to `p_batch_id`
  (else `42501`). Behavior:
  1. Upsert the `(batch_id, date)` session (`on conflict (batch_id, date)` keep the row, set
     `taken_by = auth.uid()`); get `session_id`.
     The client sends **one entry per roster student** — `{student_id, status, note?}` — where
     `status` is `present|absent|late` or `null` for unmarked (the client always submits the full
     roster, so omission is never how unmarking is expressed).
  2. For each element of `p_records`:
     - skip (with reason) if the student is not enrolled in `p_batch_id`;
     - if `status` is one of the three enum values → upsert the record
       (`on conflict (session_id, student_id) do update set status, note`); count `saved`;
     - if `status` is `null` → **delete** any existing record for that student in this session
       (handles un-marking); count `cleared`.
  3. Return `{ session_id, saved, cleared, skipped:[{student_id, reason}] }`.
  Granted to `authenticated`. Because it is `SECURITY DEFINER`, the per-row work runs after the
  single ownership check (so a teacher editing their own batch isn't blocked by per-row RLS).

## Pure logic (unit-tested, no I/O)

`lib/attendance/summary.ts`:
- **`buildConsolidated(sessions, records, students)`** → per-student `{ present, absent, late, marked,
  pctPresent }` where `pctPresent = marked === 0 ? null : round(present / marked * 100)`.
- **`buildRegisterMatrix(sessions, records, students)`** → `{ dates: string[], rows: Array<{ student,
  cells: ('P'|'A'|'L'|'')[], present, absent, late }> }` for the wide Excel export and the
  on-screen register. `'' ` for unmarked.

These are pure functions over already-fetched (RLS-scoped) data; the Excel writer in
`lib/attendance/excel.ts` (SheetJS) turns the matrix into an `.xlsx` download.

## UI (under the batch detail area; reuses Phase 0/1 minimal style)

- **`/dashboard/batches/[batchId]/attendance`** — date picker (defaults to today); roster loads with
  each student **unmarked**; per-student P/A/L toggle; Save → `save_attendance`. Opening a date that
  already has a session loads the recorded statuses for editing. `tel:` links on father/mother phones.
- **Consolidated** panel/tab on the batch — table of each student's P/A/L counts + % present
  (`buildConsolidated`), with an **Export register (Excel)** button (`buildRegisterMatrix` →
  `.xlsx`).
- A link to attendance from the batch detail page (Phase 1).

Server components fetch sessions/records (RLS-scoped); mutations via the browser client + the
`save_attendance` RPC. Reads of sessions/records for a batch are scoped automatically by RLS.

## Testing

- **pgTAP schema:** tables/columns/enum, the two uniques, FK cascades (session→records, student→records,
  batch→sessions), updated_at triggers, the `save_attendance` and `teacher_owns_session` existence.
- **pgTAP RLS isolation (priority):** cross-tenant + teacher-vs-teacher on sessions and records; that
  `save_attendance` rejects a non-owner teacher and skips a non-enrolled student; that an unmarked
  (null-status) row deletes an existing record.
- **Unit:** `buildConsolidated` and `buildRegisterMatrix` (counts, % present with marked-only
  denominator, unmarked cells blank, date ordering).
- **E2E:** owner signs in → opens a batch's attendance → marks students → saves → re-opens (statuses
  persist) → edits one → consolidated counts update.

## Reuse / Notes

- New tables follow the exact Phase 0/1 recipe; migrations continue at `0010+`, pgTAP tests at
  `0009+`.
- `teacher_owns_batch` (Phase 1) and the new `teacher_owns_session` are the reusable ownership
  predicates; both `SECURITY DEFINER` to avoid policy recursion.
- The `save_attendance` "upsert session + reconcile records (upsert marked / delete unmarked)" mirrors
  Phase 1's `import_students` write pattern.

## Open Questions / Deferred

- % present denominator uses **marked sessions** (present+absent+late), not calendar days — revisit if
  reporting needs absence-against-total-held-days.
- Attendance import / bulk backfill — deferred.
- Per-session lock/finalize (prevent edits after N days) — deferred.
