create table public.notices (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  title text not null,
  body text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notices_institute_created_idx on public.notices(institute_id, created_at desc);
create trigger notices_set_updated_at before update on public.notices
  for each row execute function public.set_updated_at();

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null default public.jwt_institute_id() references public.institutes(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_institute_idx on public.push_subscriptions(institute_id);
create index push_subscriptions_profile_idx on public.push_subscriptions(profile_id);
