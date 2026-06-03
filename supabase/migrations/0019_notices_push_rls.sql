-- NOTICES: members read; admin/teacher post (as self); creator or admin edit/delete.
alter table public.notices enable row level security;
create policy notices_select on public.notices for select
  using (institute_id = public.jwt_institute_id());
create policy notices_insert on public.notices for insert
  with check (institute_id = public.jwt_institute_id()
              and public.jwt_role() in ('admin','teacher')
              and created_by = auth.uid());
create policy notices_update on public.notices for update
  using (institute_id = public.jwt_institute_id()
         and (created_by = auth.uid() or public.jwt_role() = 'admin'))
  with check (institute_id = public.jwt_institute_id());
create policy notices_delete on public.notices for delete
  using (institute_id = public.jwt_institute_id()
         and (created_by = auth.uid() or public.jwt_role() = 'admin'));

-- PUSH_SUBSCRIPTIONS: a user manages only their own.
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_select on public.push_subscriptions for select
  using (institute_id = public.jwt_institute_id() and profile_id = auth.uid());
create policy push_subscriptions_insert on public.push_subscriptions for insert
  with check (institute_id = public.jwt_institute_id() and profile_id = auth.uid());
create policy push_subscriptions_update on public.push_subscriptions for update
  using (institute_id = public.jwt_institute_id() and profile_id = auth.uid())
  with check (institute_id = public.jwt_institute_id() and profile_id = auth.uid());
create policy push_subscriptions_delete on public.push_subscriptions for delete
  using (institute_id = public.jwt_institute_id() and profile_id = auth.uid());
