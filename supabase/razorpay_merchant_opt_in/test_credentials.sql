-- ISOLATED TEST ONLY. Separate from numbered migrations 0039–0052. Not executed.
begin;
create table public.razorpay_test_credentials (
 scope text not null check(scope='platform' or scope ~ '^shop:[0-9a-f-]{36}$'),
 version uuid not null default gen_random_uuid(),
 encrypted_value text not null,
 key_suffix text not null check(length(key_suffix)=4),
 actor uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 primary key(scope,version)
);
alter table public.razorpay_test_credentials enable row level security;
revoke all on public.razorpay_test_credentials from public,anon,authenticated,service_role;
grant select,insert on public.razorpay_test_credentials to service_role;
-- No browser grants, no deletes/updates of historical credential versions.

commit;
