-- Remembers when emails were sent, so nobody can flood an inbox from the sign-in page.
create table private.email_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  sent_at timestamptz not null default now()
);
create index email_log_lookup on private.email_log (user_id, kind, sent_at);
revoke all on private.email_log from public, anon, authenticated;

-- True when this email may go out now, and notes that it did. Server only.
create function public.claim_email(p_user uuid, p_kind text, p_gap_seconds integer, p_per_day integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || p_kind, 0));
  delete from private.email_log where sent_at < now() - interval '7 days';
  if exists (select 1 from private.email_log where user_id = p_user and kind = p_kind and sent_at > now() - make_interval(secs => p_gap_seconds))
    or (select count(*) from private.email_log where user_id = p_user and kind = p_kind and sent_at > now() - interval '1 day') >= p_per_day then
    return false;
  end if;
  insert into private.email_log (user_id, kind) values (p_user, p_kind);
  return true;
end $$;
revoke all on function public.claim_email(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_email(uuid, text, integer, integer) to service_role;
