create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
as $$
declare
  claims jsonb := event -> 'claims';
  p record;
begin
  select institute_id, role into p
  from public.profiles
  where id = (event ->> 'user_id')::uuid;

  if p.institute_id is not null then
    claims := jsonb_set(claims, '{institute_id}', to_jsonb(p.institute_id::text));
    claims := jsonb_set(claims, '{user_role}',    to_jsonb(p.role::text));
  end if;

  return jsonb_set(event, '{claims}', claims);
end $$;

-- The auth admin role must be able to run the hook.
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;

-- GoTrue calls the hook AS supabase_auth_admin. The function is not SECURITY DEFINER,
-- so it reads public.profiles under that role + RLS. Without these, the read returns
-- zero rows and claims are never injected (login silently yields no institute_id/role).
grant usage on schema public to supabase_auth_admin;
grant select on public.profiles to supabase_auth_admin;
create policy profiles_select_auth_admin
  on public.profiles for select
  to supabase_auth_admin
  using (true);
