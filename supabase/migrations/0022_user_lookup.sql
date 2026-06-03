-- Exact user-id lookup by email for the provisioning Server Action (service role only).
-- SECURITY DEFINER reads auth.users (the function owner can). Locked to service_role:
-- returning a user id by email to app users would be an email-enumeration leak.
create or replace function public.user_id_by_email(p_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1
$$;
revoke all on function public.user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.user_id_by_email(text) to service_role;
