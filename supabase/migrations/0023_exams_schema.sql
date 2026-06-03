create table public.marksheet_templates (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  name text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger marksheet_templates_set_updated_at before update on public.marksheet_templates
  for each row execute function public.set_updated_at();

create table public.template_subjects (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  template_id uuid not null references public.marksheet_templates(id) on delete cascade,
  name text not null,
  max_marks numeric(6,2) not null check (max_marks > 0),
  pass_marks numeric(6,2) not null default 0 check (pass_marks >= 0 and pass_marks <= max_marks),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index template_subjects_template_idx on public.template_subjects(template_id);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  template_id uuid references public.marksheet_templates(id) on delete set null,
  batch_id uuid not null references public.batches(id) on delete cascade,
  name text not null,
  exam_date date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index exams_batch_idx on public.exams(batch_id);
create trigger exams_set_updated_at before update on public.exams
  for each row execute function public.set_updated_at();

create table public.exam_subjects (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  name text not null,
  max_marks numeric(6,2) not null check (max_marks > 0),
  pass_marks numeric(6,2) not null default 0 check (pass_marks >= 0 and pass_marks <= max_marks),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index exam_subjects_exam_idx on public.exam_subjects(exam_id);

create table public.marks (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  exam_subject_id uuid not null references public.exam_subjects(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  obtained_marks numeric(6,2) not null check (obtained_marks >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exam_subject_id, student_id)
);
create index marks_exam_idx on public.marks(exam_id);
create index marks_student_idx on public.marks(student_id);
create trigger marks_set_updated_at before update on public.marks
  for each row execute function public.set_updated_at();
