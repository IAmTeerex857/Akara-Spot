-- What happened to each delivery from WhatsApp, never what it said. For finding out why a message did not arrive.
create table public.webhook_checks (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  result text not null,
  number_id text,
  detail text
);
alter table public.webhook_checks enable row level security;
revoke all on public.webhook_checks from public, anon, authenticated;
grant all on public.webhook_checks to service_role;
