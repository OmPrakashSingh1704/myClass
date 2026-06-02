create type public.attendance_status as enum ('present', 'absent', 'late');

create table public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete cascade,
  date date not null,
  taken_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (batch_id, date)
);
create index attendance_sessions_batch_id_idx on public.attendance_sessions(batch_id);
create trigger attendance_sessions_set_updated_at before update on public.attendance_sessions
  for each row execute function public.set_updated_at();

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  session_id uuid not null references public.attendance_sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status public.attendance_status not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, student_id)
);
create index attendance_records_session_id_idx on public.attendance_records(session_id);
create index attendance_records_student_id_idx on public.attendance_records(student_id);
create trigger attendance_records_set_updated_at before update on public.attendance_records
  for each row execute function public.set_updated_at();
