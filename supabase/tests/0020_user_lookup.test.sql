begin;
select plan(4);

select has_function('public', 'user_id_by_email', 'user_id_by_email exists');
-- returns the right id for a seeded email
insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'LookUp@Example.com');
select is(public.user_id_by_email('lookup@example.com'), '11111111-1111-1111-1111-111111111111'::uuid,
  'case-insensitive lookup returns the user id');
select is(public.user_id_by_email('nobody@example.com'), null, 'unknown email returns null');
-- locked down: authenticated role must NOT have execute (email-enumeration guard)
select is(
  has_function_privilege('authenticated', 'public.user_id_by_email(text)', 'execute'),
  false, 'authenticated cannot execute user_id_by_email');

select * from finish();
rollback;
