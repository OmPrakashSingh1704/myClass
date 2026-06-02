-- BATCHES
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  name text not null,
  subject text,
  schedule text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index batches_institute_id_idx on public.batches(institute_id);
create trigger batches_set_updated_at before update on public.batches
  for each row execute function public.set_updated_at();

-- BATCH ↔ TEACHER ASSIGNMENT (ownership)
create table public.batch_teachers (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (batch_id, teacher_id)
);
create index batch_teachers_teacher_id_idx on public.batch_teachers(teacher_id);
create index batch_teachers_batch_id_idx on public.batch_teachers(batch_id);

-- STUDENTS
create table public.students (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  name text not null,
  roll_no text,
  parent_name text,
  father_phone text,
  mother_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index students_institute_id_idx on public.students(institute_id);
create unique index students_institute_roll_uniq
  on public.students(institute_id, roll_no) where roll_no is not null;
create trigger students_set_updated_at before update on public.students
  for each row execute function public.set_updated_at();

-- ENROLLMENTS (student ↔ batch)
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (student_id, batch_id)
);
create index enrollments_batch_id_idx on public.enrollments(batch_id);
create index enrollments_student_id_idx on public.enrollments(student_id);
