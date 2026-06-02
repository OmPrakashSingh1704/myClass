-- Atomically create an institute and make the caller its admin.
-- security definer bypasses RLS, but guards prevent misuse:
--   * caller must be authenticated
--   * caller must NOT already have a profile (one institute per first-run)
create or replace function public.create_institute(
  institute_name text,
  owner_full_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_institute_id uuid;
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if exists (select 1 from public.profiles where id = caller) then
    raise exception 'user already belongs to an institute' using errcode = '23505';
  end if;

  insert into public.institutes (name) values (institute_name)
  returning id into new_institute_id;

  insert into public.profiles (id, institute_id, role, full_name)
  values (caller, new_institute_id, 'admin', owner_full_name);

  return new_institute_id;
end $$;

revoke all on function public.create_institute(text, text) from public;
grant execute on function public.create_institute(text, text) to authenticated;

-- A user must be able to read their own profile row even before their JWT
-- carries an institute_id claim (e.g. immediately after onboarding).
create policy profiles_select_own
  on public.profiles for select
  using (id = auth.uid());
