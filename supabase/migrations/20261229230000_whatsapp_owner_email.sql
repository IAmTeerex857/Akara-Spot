-- When the owners were emailed about a request, so each order is announced once.
alter table public.requests add column notified_at timestamptz;
