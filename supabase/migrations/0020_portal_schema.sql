alter table public.students
  add column profile_id uuid references public.profiles(id) on delete set null;
create unique index students_profile_uniq on public.students(profile_id) where profile_id is not null;

create table public.parent_links (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  parent_profile_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (parent_profile_id, student_id)
);
create index parent_links_parent_idx on public.parent_links(parent_profile_id);
create index parent_links_student_idx on public.parent_links(student_id);
