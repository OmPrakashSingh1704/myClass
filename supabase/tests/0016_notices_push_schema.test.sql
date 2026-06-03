begin;
select plan(10);

select has_table('public', 'notices', 'notices exists');
select has_table('public', 'push_subscriptions', 'push_subscriptions exists');
select col_is_fk('public', 'notices', 'created_by', 'notices.created_by FK');
select col_is_fk('public', 'push_subscriptions', 'profile_id', 'push_subscriptions.profile_id FK');
select is(
  (select count(*)::int from pg_indexes where schemaname='public' and tablename='push_subscriptions'
     and indexdef ilike '%unique%endpoint%'),
  1, 'unique(endpoint) on push_subscriptions');
select is((select confdeltype::text from pg_constraint where conname='push_subscriptions_profile_id_fkey'), 'c',
  'push_subscriptions.profile_id ON DELETE CASCADE');
select has_column('public', 'push_subscriptions', 'keys', 'push_subscriptions.keys (jsonb)');
select has_trigger('public', 'notices', 'notices_set_updated_at', 'notices updated_at trigger');
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='notices' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'notices.institute_id defaults to jwt_institute_id()');
select is(
  (select count(*)::int from information_schema.columns
     where table_schema='public' and table_name='push_subscriptions' and column_name='institute_id'
       and column_default ilike '%jwt_institute_id%'),
  1, 'push_subscriptions.institute_id defaults to jwt_institute_id()');

select * from finish();
rollback;
