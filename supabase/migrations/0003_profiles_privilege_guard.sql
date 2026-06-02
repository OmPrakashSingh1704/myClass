-- Prevent non-admins from changing privileged columns on profiles (role/institute_id/id)
-- even though the row-update policy lets them edit their own row (name/phone).
create or replace function public.profiles_guard_privileged_columns()
returns trigger language plpgsql
set search_path = '' as $$
begin
  if public.jwt_role() is distinct from 'admin' then
    if new.role is distinct from old.role
       or new.institute_id is distinct from old.institute_id
       or new.id is distinct from old.id then
      raise exception 'only admins may change role, institute_id, or id'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_privileged_columns
  before update on public.profiles
  for each row execute function public.profiles_guard_privileged_columns();
