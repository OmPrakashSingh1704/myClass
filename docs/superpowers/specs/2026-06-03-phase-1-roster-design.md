# MyClass Online — Phase 1 (Roster) Design Spec

**Date:** 2026-06-03
**Status:** Approved (design phase)
**Builds on:** Phase 0 Foundation (`2026-06-02-phase-0-foundation.md`), product spec
`2026-06-02-myclass-online-design.md`.

## Summary

Phase 1 delivers the **roster**: batches, students, and the relationships between them, plus
**Excel import/export**. It introduces a batch↔teacher ownership model — teachers own and manage
the batches they create (or are assigned to), admins manage everything in their institute. Every
new table reuses the Phase 0 multi-tenant RLS pattern keyed on `jwt_institute_id()` + `jwt_role()`,
extended with `EXISTS`-based ownership scoping for teachers.

## Decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Permission model | **Teachers own their batches.** Admins manage all batches/students/enrollments in the institute; teachers manage only batches assigned to them and the rosters of those batches. |
| Batch creation | **Teachers can create batches** (auto-assigned to themselves); admins can also create batches and assign teachers. |
| Excel import | **Import into a batch, upsert by `roll_no`.** Rows whose `roll_no` already exists in the institute update that student; new ones are created; all imported students are enrolled in the target batch; invalid rows are skipped and reported. Idempotent re-import. |
| Import mechanism | **`SECURITY DEFINER` RPC** `import_students` with an explicit ownership guard (keeps validation/upsert server-side and works on re-import). |
| Student columns (V1) | `name` (required), `roll_no`, `parent_name`, `father_phone`, `mother_phone`. |

## Goals

- Batches CRUD with teacher ownership; teachers self-serve batch creation.
- Students CRUD; enroll/unenroll students into batches (M:N).
- Excel: downloadable template, idempotent import-into-batch, roster export.
- Hard multi-tenant isolation **and** intra-tenant ownership isolation (teacher A ≠ teacher B),
  enforced by RLS and proven by tests.

## Non-Goals (Phase 1)

- Attendance (Phase 2), fees (Phase 3), notices/push (Phase 4), parent/student portal & reports
  (Phase 5).
- Bulk operations beyond Excel import (no multi-select bulk edit/delete UI).
- Online payment, messaging, exams.
- Student self-signup / parent linking (Phase 5).

## Data Model

All tables include `institute_id` (FK → `institutes.id`, `on delete cascade`) and
`created_at`/`updated_at` with the shared `set_updated_at()` trigger from Phase 0.

- **`batches`** — `id`, `institute_id`, `name` (not null), `subject`, `schedule` (text, free-form
  for V1), `created_by` (→ `profiles.id`, nullable).
- **`batch_teachers`** — `id`, `institute_id`, `batch_id` (→ `batches`, cascade),
  `teacher_id` (→ `profiles`, cascade); unique `(batch_id, teacher_id)`. Membership in this table
  is the definition of "teacher owns batch".
- **`students`** — `id`, `institute_id`, `name` (not null), `roll_no` (text, nullable),
  `parent_name`, `father_phone`, `mother_phone`. Partial unique index
  `(institute_id, roll_no) where roll_no is not null` — the upsert key.
- **`enrollments`** — `id`, `institute_id`, `student_id` (→ `students`, cascade),
  `batch_id` (→ `batches`, cascade); unique `(student_id, batch_id)`.

Indexes: `batch_teachers(teacher_id)`, `batch_teachers(batch_id)`, `enrollments(batch_id)`,
`enrollments(student_id)`, `students(institute_id)`.

## RLS Model

Helpers from Phase 0: `jwt_institute_id()`, `jwt_role()`. All policies first require
`institute_id = jwt_institute_id()` (tenant isolation). On top of that:

**`batches`**
- SELECT: admin → all in institute; teacher → batches where they are in `batch_teachers`.
- INSERT: admin or teacher, `institute_id = jwt_institute_id()` (creation primarily via the
  `create_batch` RPC, but the policy permits a direct insert in-institute).
- UPDATE/DELETE: admin → any in institute; teacher → only batches they're assigned to
  (`EXISTS` in `batch_teachers`).

**`batch_teachers`**
- SELECT: any institute member (needed to compute ownership).
- INSERT/DELETE: **admin only**. Teachers never write this table directly. A teacher's
  self-assignment to a batch they create happens exclusively inside the `create_batch`
  `SECURITY DEFINER` RPC (which bypasses RLS). A direct teacher self-insert policy was rejected in
  adversarial review: it would let any teacher self-assign onto another teacher's batch and seize
  its roster/students.

**`students`**
- SELECT: admin → all in institute; teacher → students enrolled in a batch the teacher owns
  (`EXISTS` over `enrollments` ⋈ `batch_teachers`).
- INSERT: **admin only** (in-institute). Teachers do NOT get a direct insert policy — teacher
  student creation always goes through the `import_students` RPC (single-row for a manual "add
  student", multi-row for Excel), which creates **and** enrolls atomically. This avoids the
  create-then-read RLS gap (a freshly inserted, not-yet-enrolled student would otherwise be hidden
  from the teacher's SELECT policy) and keeps a teacher from creating floating students unattached
  to their batches.
- UPDATE/DELETE: admin → all in institute; teacher → students enrolled in one of their batches.
- A teacher must not move a student to another institute: enforced by
  `WITH CHECK (institute_id = jwt_institute_id())` on UPDATE.

**`enrollments`**
- SELECT: admin → institute; teacher → enrollments for batches they own.
- INSERT: admin (institute); teacher only into a batch they own, student in same institute.
- DELETE: admin (institute); teacher only for their batches.

**Isolation test matrix (the gate):** institute A vs institute B (cross-tenant, all tables);
within institute A, teacher T1 (owns batch X) vs teacher T2 (owns batch Y) — T1 cannot read or
modify batch Y, its enrollments, or students enrolled only in Y; admin can do all. Plus: teacher
cannot move a row cross-institute; teacher self-assignment cannot assign another user.

## RPCs

- **`create_batch(p_name text, p_subject text default null, p_schedule text default null)`**
  `returns uuid`, `SECURITY DEFINER`, `search_path = public`. Guards: caller authenticated and
  has a profile (institute member). Creates the batch in the caller's institute with
  `created_by = auth.uid()`; if the caller's role is `teacher`, inserts a `batch_teachers` row for
  them (admins may create without owning). Granted to `authenticated`.

- **`import_students(p_batch_id uuid, p_rows jsonb)`** `returns jsonb`, `SECURITY DEFINER`,
  `search_path = public`. Guards: caller is an admin of the batch's institute, OR a teacher
  assigned to `p_batch_id`; the batch must belong to the caller's institute. For each element of
  `p_rows` (`{name, roll_no, parent_name, father_phone, mother_phone}`): validate (name required;
  trim/normalize); if `roll_no` is present and matches an existing student in the institute:
  **only update/enroll that student if the caller can already access it** (admin, or the student is
  enrolled in a batch the caller owns) — otherwise the roll_no belongs to another teacher's student,
  so skip the row with a reason (a teacher must not silently hijack/re-parent another teacher's
  student). On update, optional contact fields use **`coalesce(new, existing)`** so a sparse sheet
  (e.g. names + roll numbers only) does not wipe existing parent/phone data. New roll_nos insert a
  new student. Enroll the (accessible) student into `p_batch_id` (idempotent on the
  `(student_id, batch_id)` unique). Returns `{created, updated, enrolled, skipped:[{row, reason}]}`.
  Granted to `authenticated`. The `SECURITY DEFINER` body does the per-row work after the single
  ownership check, so a teacher re-importing into their own batch is not blocked by per-student RLS.

## UI (reuses Phase 0 minimal inline-styled components)

- **`/dashboard/batches`** — list (teacher: their batches; admin: all) + "New batch" form
  (calls `create_batch`).
- **`/dashboard/batches/[batchId]`** — batch detail: roster table; add/edit student; enroll/unenroll;
  buttons for **Download template**, **Import Excel**, **Export Excel**; import shows the RPC summary.
- Student add/edit is an inline form or small modal on the batch detail page. **Add** calls
  `import_students(batchId, [oneRow])` so creation + enrollment is atomic and immediately
  RLS-visible to the teacher; **edit** is a direct `students` update (permitted because the student
  is enrolled in the teacher's batch).
- Server components fetch via RLS-scoped queries; mutations via the browser client / RPCs.

## Excel (SheetJS `xlsx`)

- **Template:** client generates an `.xlsx` with one header row: `name, roll_no, parent_name,
  father_phone, mother_phone`.
- **Import:** parse the chosen file client-side into row objects, pass to `import_students`, render
  the summary (created/updated/skipped with reasons).
- **Export:** read the batch roster (RLS-scoped) and write an `.xlsx` with the same columns, so an
  exported sheet can be edited and re-imported.

## Testing

- **pgTAP schema tests:** tables, columns, FKs/cascade, the partial unique index, the M:N uniques,
  the two RPCs exist with correct return types.
- **pgTAP RLS isolation tests (priority):** the full matrix above (cross-tenant + teacher-vs-teacher
  + admin), and that `create_batch` self-assigns a teacher and `import_students` rejects a
  non-owner teacher.
- **Unit tests:** the import row validation/normalization helper (required name, trimming, phone
  cleanup, roll_no handling) — extracted as a pure function and tested independently.
- **E2E:** teacher signs in → creates a batch → downloads template → imports a sheet → roster shows
  the students → re-imports an edited sheet → counts update (idempotent), no duplicates.

## Reuse / Refactor Notes

- New tables follow the exact Phase 0 recipe: `institute_id`, `enable row level security`,
  `set_updated_at` trigger, policies on `jwt_institute_id()`/`jwt_role()`, pgTAP isolation test
  before app code.
- Migrations continue numeric sequence after Phase 0's `0005` (next: `0006`+).
- If the import row-validation logic is shared between the unit test and any client-side
  pre-validation, keep it in one small module (`lib/students/import.ts`) with no I/O.

## Open Questions / Deferred

- `schedule` is free-form text in V1; a structured timetable is a later phase.
- Per-batch roll-number uniqueness (vs institute-wide) — institute-wide chosen for the upsert key;
  revisit if institutes reuse roll numbers across batches.
- Bulk unenroll / move-between-batches UI — deferred.
