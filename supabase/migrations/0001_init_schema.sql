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

-- Claim helpers used by RLS policies and the app.
-- search_path is pinned to '' (schema-injection hardening for functions used in RLS);
-- auth.jwt() is fully schema-qualified so it still resolves. jwt_institute_id() is
-- plpgsql so a malformed (non-uuid) claim returns NULL instead of erroring inside a policy.
create or replace function public.jwt_institute_id()
returns uuid language plpgsql stable
set search_path = '' as $$
begin
  return nullif(auth.jwt() ->> 'institute_id', '')::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

-- Named jwt_role() (NOT current_role_name) to avoid confusion with the Postgres
-- built-in current_role, and to match the jwt_ prefix of its sibling.
create or replace function public.jwt_role()
returns text language sql stable
set search_path = '' as $$
  select auth.jwt() ->> 'user_role'
$$;

-- Shared updated_at maintenance: timestamps default to now() on insert but must be
-- refreshed on update. Reused by every table with an updated_at column.
create or replace function public.set_updated_at()
returns trigger language plpgsql
set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger institutes_set_updated_at
  before update on public.institutes
  for each row execute function public.set_updated_at();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
