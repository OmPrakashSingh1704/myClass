# MyClass Online — Exams & Marksheets Design Spec

**Date:** 2026-06-03
**Status:** Approved (design phase)
**Builds on:** V1 (Phases 0–5), product spec `2026-06-02-myclass-online-design.md`. First post-V1 phase.

## Summary

Adds **exams and marksheets**: an admin defines reusable **marksheet templates** (subjects with max +
pass marks); an admin or the owning teacher creates an **exam** for a batch from a template (subjects
snapshotted), enters per-student marks in a grid, and a **PDF marksheet** is produced per student
(per-subject obtained/max + pass/fail, total, overall %, letter grade, and an overall Pass/Fail by %).
Parents/students see their results and download their marksheet. Reuses the V1 ownership-RLS,
`SECURITY DEFINER` save-RPC, `pdf-lib` Edge Function, and portal `is_my_student` patterns.

## Decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Model | **Reusable template → exams.** Templates (subjects + max/pass marks) are reused; an exam applies a template to a batch and **snapshots** the subjects into `exam_subjects` (template edits never change past exams). |
| Permissions | Templates: SELECT by staff (admin/teacher), write **admin-only**. Exams/marks: admin **or owning teacher** of the batch (write); parents/students **read their own** (portal). |
| Marksheet | Per-subject obtained/max + **pass/fail** (vs subject `pass_marks`); total obtained/max; overall **%**; **letter grade** (A ≥90 / B ≥75 / C ≥60 / D ≥40 / else F); **overall result = Pass if overall % ≥ 40, else Fail**. |
| Grade bands | Hard-coded A/B/C/D/F by % in a pure helper (configurable later). |
| Marksheet output | **Server-generated PDF** via a 3rd Edge Function `marksheet` (Deno + `pdf-lib`), authorized by RLS. |

## Goals

- Admins define reusable marksheet templates (subjects, max + pass marks).
- Admins/owning teachers create exams from a template for a batch and enter marks in a grid.
- A per-student PDF marksheet (totals, %, grade, per-subject pass/fail, overall result).
- Parents/students read their results and download their marksheet.
- Multi-tenant + teacher-ownership + portal isolation, proven by tests.

## Non-Goals

- Weighted subjects / grace marks / re-evaluation workflows.
- Rank/percentile across the batch; cumulative cross-exam transcripts (single-exam marksheet in V1).
- Configurable grade scales / per-institute grading rules (hard-coded bands in V1).
- Marks import from Excel; push notification on results (could reuse `send-push` later).
- Editing a template re-applying to existing exams (snapshot is intentional).

## Data Model

All tables include `institute_id` (FK → `institutes`, cascade, default `jwt_institute_id()`) +
`created_at` (+ `updated_at` + `set_updated_at` on the mutable parents).

- **`marksheet_templates`** — `id`, `institute_id`, `name` (not null), `created_by`, timestamps.
- **`template_subjects`** — `id`, `institute_id`, `template_id` (→ templates, cascade), `name`,
  `max_marks` numeric(6,2) (check > 0), `pass_marks` numeric(6,2) (check `>= 0 and <= max_marks`),
  `position` int. Index on `template_id`.
- **`exams`** — `id`, `institute_id`, `template_id` (→ templates, null on delete; provenance only),
  `batch_id` (→ batches, cascade), `name`, `exam_date` date, `created_by`, timestamps. Index on
  `batch_id`.
- **`exam_subjects`** — `id`, `institute_id`, `exam_id` (→ exams, cascade), `name`, `max_marks`,
  `pass_marks`, `position` — **snapshot** from the template at `create_exam`. Index on `exam_id`.
- **`marks`** — `id`, `institute_id`, `exam_id` (→ exams, cascade), `exam_subject_id`
  (→ exam_subjects, cascade), `student_id` (→ students, cascade), `obtained_marks` numeric(6,2)
  (check `>= 0`), timestamps. **Unique `(exam_subject_id, student_id)`**. Indexes on
  `exam_id`, `student_id`.

## RLS Model

Reuses `jwt_institute_id()`, `jwt_role()`, `teacher_owns_batch()`, `is_my_student()`. New
`SECURITY DEFINER` helper **`teacher_owns_exam(exam_id)`** (true if the exam's batch is owned by
`auth.uid()`), and **`is_my_exam(exam_id)`** (true if the caller has a student enrolled in the exam's
batch via `is_my_student`) for portal reads. Both `stable`, `set search_path=''`, granted authenticated.

- **`marksheet_templates` / `template_subjects`**
  - SELECT: `institute_id = jwt_institute_id()` AND `jwt_role() in ('admin','teacher')` (staff pick a template).
  - INSERT/UPDATE/DELETE: `... AND jwt_role() = 'admin'`.
- **`exams`** (has `batch_id`, `id`)
  - SELECT: `institute_id = jwt_institute_id()` AND (`admin` OR `teacher_owns_batch(batch_id)` OR `is_my_exam(id)`).
  - INSERT/UPDATE/DELETE: `... AND (admin OR teacher_owns_batch(batch_id))` (no portal writes).
- **`exam_subjects`** (has `exam_id`)
  - SELECT: `institute_id = jwt_institute_id()` AND (`admin` OR `teacher_owns_exam(exam_id)` OR `is_my_exam(exam_id)`).
  - INSERT/UPDATE/DELETE: `... AND (admin OR teacher_owns_exam(exam_id))` (no portal writes).
- **`marks`**
  - SELECT: `... AND (admin OR teacher_owns_exam(exam_id) OR is_my_student(student_id))`.
  - INSERT/UPDATE/DELETE: `... AND (admin OR teacher_owns_exam(exam_id))` (no portal writes).

**Isolation test gate:** staff-only template visibility (portal role sees no templates); teacher-vs-teacher
on exams/marks (T1 can't read/write T2's batch exams); portal student/parent reads only their own
exams/marks, no writes; cross-tenant zero; over-max enforced at the RPC (and a check constraint on marks ≥ 0).

## RPCs (`SECURITY DEFINER`)

- **`create_exam(p_template_id uuid, p_batch_id uuid, p_name text, p_exam_date date) returns uuid`** —
  guards: caller authenticated; template + batch in caller's institute; caller is admin OR owns the
  batch. Inserts the exam, then **snapshots** every `template_subjects` row of the template into
  `exam_subjects` (name/max/pass/position). Returns `exam_id`.
- **`save_marks(p_exam_id uuid, p_rows jsonb) returns jsonb`** — guards: exam in institute; caller
  admin OR owns the exam's batch. Each row `{student_id, exam_subject_id, obtained_marks}`:
  skip if the student isn't enrolled in the exam's batch, or `exam_subject_id` isn't part of this exam;
  if `obtained_marks` is null → delete any existing mark (clear); else validate
  `0 ≤ obtained ≤ exam_subject.max_marks` (skip with reason if over) and upsert
  (`on conflict (exam_subject_id, student_id) do update`). Returns `{saved, cleared, skipped}`.
  Mirrors `save_attendance`.

## Pure Helper (unit-tested)

`lib/exams/marksheet.ts` — **`buildMarksheet(subjects, marks)`**:
- per subject: `{ name, max, pass_marks, obtained (or null if unmarked), passed: obtained != null && obtained >= pass_marks }`
- `totalMax`, `totalObtained` (sum of obtained, treating unmarked as 0 for the total),
- `pct = totalMax === 0 ? null : round(totalObtained / totalMax * 100)`,
- `grade` from the band (`pct>=90 A`, `>=75 B`, `>=60 C`, `>=40 D`, else `F`; null pct → '—'),
- `result = pct === null ? '—' : pct >= 40 ? 'Pass' : 'Fail'`.
The `marksheet` Edge Function computes the same inline (Deno can't import `@/lib`); the lib version is
the unit-tested source of truth.

## Marksheet — `marksheet` Edge Function

`supabase/functions/marksheet/index.ts` (Deno + `npm:pdf-lib`). Invoked `{ exam_id, student_id }` with
the caller's JWT. Reads the exam, student, `exam_subjects`, and that student's `marks` **as the caller
(RLS)** — empty student/exam read → 403. Renders a one-page PDF (institute/exam/student header, a
subjects table with obtained/max + Pass/Fail, then total, %, grade, overall result). Returns
`application/pdf`. (3rd Edge Function; same layout/secrets as `send-push`/`student-report`.)

## UI

- **Admin templates** (`/dashboard/templates`): create a template + its subjects (name, max, pass);
  list templates. Admin-only.
- **Batch exams** (`/dashboard/batches/[batchId]/exams`): list the batch's exams; "New exam" (pick a
  template + name + date → `create_exam`); open an exam → a **marks grid** (rows = enrolled students,
  columns = exam subjects, cells = number inputs) → `save_marks`; a per-student "Download marksheet".
  Admin or owning teacher.
- **Portal** (`/dashboard/me/marks`): a student/parent sees their exams with total/%/grade/result and a
  "Download marksheet" button per exam. Reuses the child switcher.
- A "Marksheet" PDF download button (client) invokes the `marksheet` function and saves the blob
  (reuse the `download-report.tsx` pattern; a small `download-marksheet.tsx`).

## Testing

- **pgTAP schema:** the 5 tables, FKs/cascades, `marks` unique `(exam_subject_id, student_id)`,
  `pass_marks <= max_marks` + `obtained >= 0` checks, `institute_id` defaults, helpers/RPCs exist.
- **pgTAP RLS isolation (priority):** staff-only templates (portal role sees 0); teacher-vs-teacher on
  exams/marks; portal student/parent reads only their own exam/marks, no writes; cross-tenant zero.
- **pgTAP RPC tests:** `create_exam` snapshots subjects + ownership guard; `save_marks` upsert/clear,
  enrollment skip, over-max reject, non-owner reject.
- **Unit:** `buildMarksheet` (grades at each band boundary, pass/fail per subject, overall %,
  result thresholds, unmarked subjects, empty exam).
- **Edge Function:** `marksheet` boots + returns `application/pdf` for an authorized caller; 403 otherwise.
- **E2E:** admin creates a template → (owning teacher or admin) creates an exam for a batch + enters
  marks → a provisioned student logs in → sees their result on `/dashboard/me/marks` → marksheet
  download button present.

## Reuse / Notes

- Migrations continue at `0023+`; pgTAP tests at `0021+`. 3rd Edge Function (`marksheet`) follows the
  `send-push`/`student-report` layout; `tsconfig.json` already excludes `supabase/`.
- New helpers (`teacher_owns_exam`, `is_my_exam`) join the `SECURITY DEFINER` ownership-helper family.
- `create_exam`/`save_marks` mirror `create_batch`+`save_attendance`; the snapshot pattern keeps
  historical marksheets stable.
- `buildMarksheet` (lib) is the unit-tested mirror of the function's inline math (Deno import limitation).

## Open Questions / Deferred

- Cumulative/term transcripts, rank, weighting, grace marks, configurable grade scales — deferred.
- Result-published push to parents (reuse `send-push`) — deferred.
- Marks Excel import — deferred.
