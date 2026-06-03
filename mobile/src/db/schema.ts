export type Migration = { version: number; statements: string[] }

/** Offline schema (no institute_id / auth / RLS). UUIDs are text, generated client-side.
 *  Each version's statements are applied in order, once, tracked in `schema_version`. */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      `create table if not exists settings (
        id integer primary key check (id = 1),
        institute_name text not null default '',
        teacher_name text not null default '',
        updated_at text not null default (datetime('now'))
      )`,
      `create table if not exists batches (
        id text primary key,
        name text not null,
        subject text,
        schedule text,
        created_at text not null default (datetime('now'))
      )`,
      `create table if not exists students (
        id text primary key,
        name text not null,
        roll_no text,
        parent_name text,
        father_phone text,
        mother_phone text,
        photo_path text,
        created_at text not null default (datetime('now'))
      )`,
      `create table if not exists enrollments (
        id text primary key,
        student_id text not null references students(id) on delete cascade,
        batch_id text not null references batches(id) on delete cascade,
        created_at text not null default (datetime('now')),
        unique (student_id, batch_id)
      )`,
      `create table if not exists attendance_sessions (
        id text primary key,
        batch_id text not null references batches(id) on delete cascade,
        date text not null,
        created_at text not null default (datetime('now')),
        unique (batch_id, date)
      )`,
      `create table if not exists attendance_records (
        id text primary key,
        session_id text not null references attendance_sessions(id) on delete cascade,
        student_id text not null references students(id) on delete cascade,
        status text not null check (status in ('present','absent','late')),
        unique (session_id, student_id)
      )`,
      `create table if not exists fee_plans (
        id text primary key,
        name text not null,
        amount real not null check (amount >= 0),
        period text not null default 'monthly' check (period in ('one_time','monthly','quarterly','yearly')),
        created_at text not null default (datetime('now'))
      )`,
      `create table if not exists fee_invoices (
        id text primary key,
        student_id text not null references students(id) on delete cascade,
        plan_id text references fee_plans(id) on delete set null,
        title text,
        amount real not null check (amount >= 0),
        due_date text,
        period_label text,
        created_at text not null default (datetime('now'))
      )`,
      `create unique index if not exists fee_invoices_plan_period_uniq
        on fee_invoices(plan_id, student_id, period_label) where plan_id is not null`,
      `create table if not exists fee_payments (
        id text primary key,
        invoice_id text not null references fee_invoices(id) on delete cascade,
        amount real not null check (amount > 0),
        method text not null default 'cash' check (method in ('cash','upi','cheque','bank','other')),
        reference text,
        receipt_no text not null,
        paid_at text not null default (datetime('now')),
        note text
      )`,
      `create table if not exists fee_receipt_counter (
        id integer primary key check (id = 1),
        next_no integer not null default 1
      )`,
      `create table if not exists marksheet_templates (
        id text primary key,
        name text not null,
        created_at text not null default (datetime('now'))
      )`,
      `create table if not exists template_subjects (
        id text primary key,
        template_id text not null references marksheet_templates(id) on delete cascade,
        name text not null,
        max_marks real not null check (max_marks > 0),
        pass_marks real not null default 0 check (pass_marks >= 0 and pass_marks <= max_marks),
        position integer not null default 0
      )`,
      `create table if not exists exams (
        id text primary key,
        template_id text references marksheet_templates(id) on delete set null,
        batch_id text not null references batches(id) on delete cascade,
        name text not null,
        exam_date text,
        created_at text not null default (datetime('now'))
      )`,
      `create table if not exists exam_subjects (
        id text primary key,
        exam_id text not null references exams(id) on delete cascade,
        name text not null,
        max_marks real not null check (max_marks > 0),
        pass_marks real not null default 0,
        position integer not null default 0
      )`,
      `create table if not exists marks (
        id text primary key,
        exam_id text not null references exams(id) on delete cascade,
        exam_subject_id text not null references exam_subjects(id) on delete cascade,
        student_id text not null references students(id) on delete cascade,
        obtained_marks real not null check (obtained_marks >= 0),
        unique (exam_subject_id, student_id)
      )`,
      `insert or ignore into settings (id) values (1)`,
      `insert or ignore into fee_receipt_counter (id) values (1)`,
    ],
  },
  {
    version: 2,
    statements: [
      `create unique index if not exists students_roll_uniq on students(roll_no) where roll_no is not null`,
    ],
  },
  {
    version: 3,
    statements: [
      `alter table settings add column country_code text not null default '91'`,
    ],
  },
]
