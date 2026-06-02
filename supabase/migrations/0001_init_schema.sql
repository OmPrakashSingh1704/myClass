-- Enums
create type public.user_role as enum ('admin', 'teacher', 'parent', 'student');

-- Tenant root
create table public.institutes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan text not null default 'free',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One profile per auth user; carries tenant + role
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  institute_id uuid not null references public.institutes (id) on delete cascade,
  role public.user_role not null,
  full_name text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_institute_id_idx on public.profiles (institute_id);

-- Claim helpers used by RLS policies and the app
create or replace function public.jwt_institute_id()
returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'institute_id', '')::uuid
$$;

create or replace function public.current_role_name()
returns text language sql stable as $$
  select auth.jwt() ->> 'user_role'
$$;
