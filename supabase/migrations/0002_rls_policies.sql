-- Enable RLS
alter table public.institutes enable row level security;
alter table public.profiles  enable row level security;

-- INSTITUTES: a user may read only their own institute.
create policy institutes_select_own
  on public.institutes for select
  using (id = public.jwt_institute_id());

-- Only admins may update their own institute.
create policy institutes_update_admin
  on public.institutes for update
  using (id = public.jwt_institute_id() and public.jwt_role() = 'admin')
  with check (id = public.jwt_institute_id() and public.jwt_role() = 'admin');

-- PROFILES: read profiles within your institute.
create policy profiles_select_same_tenant
  on public.profiles for select
  using (institute_id = public.jwt_institute_id());

-- Admins manage profiles within their institute; non-admins may update only themselves.
create policy profiles_insert_admin
  on public.profiles for insert
  with check (institute_id = public.jwt_institute_id()
              and public.jwt_role() = 'admin');

create policy profiles_update_self_or_admin
  on public.profiles for update
  using (institute_id = public.jwt_institute_id()
         and (id = auth.uid() or public.jwt_role() = 'admin'))
  with check (institute_id = public.jwt_institute_id());

create policy profiles_delete_admin
  on public.profiles for delete
  using (institute_id = public.jwt_institute_id()
         and public.jwt_role() = 'admin');
