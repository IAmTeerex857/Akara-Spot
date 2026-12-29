-- WhatsApp messages waiting for someone in the office. One request holds everything a person has sent since they were last dealt with.
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  -- WhatsApp's own id for the person. Their phone number can be missing, so it is never the key.
  sender text not null check (length(sender) between 1 and 200),
  phone text not null default '',
  name text not null default '',
  -- [{ id, kind, text, at }], oldest first.
  messages jsonb not null,
  last_message text not null,
  -- What the AI made of the messages. Empty until it has read the latest one.
  reading jsonb,
  status text not null default 'waiting' check (status in ('waiting', 'ordered', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index requests_one_waiting on public.requests (sender) where status = 'waiting';
create index requests_recent on public.requests (updated_at);

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
create trigger touch before update on public.requests for each row execute function private.touch();

-- WhatsApp may deliver the same message more than once, for up to 7 days.
create table private.whatsapp_seen (id text primary key, seen_at timestamptz not null default now());
alter table private.whatsapp_seen enable row level security;

-- Adds one message. Returns nothing when it was already here. Server only.
create function public.receive_whatsapp(p_id text, p_sender text, p_phone text, p_name text, p_kind text, p_text text, p_at timestamptz)
returns setof public.requests
language plpgsql security definer set search_path = '' as $$
declare r public.requests; m jsonb := jsonb_build_object('id', p_id, 'kind', p_kind, 'text', p_text, 'at', p_at); latest jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('whatsapp:' || p_sender, 0));
  delete from private.whatsapp_seen where seen_at < now() - interval '30 days';
  insert into private.whatsapp_seen (id) values (p_id) on conflict do nothing;
  if not found then return; end if;
  select * into r from public.requests q where q.sender = p_sender and q.status = 'waiting' for update;
  if found then
    -- Messages can arrive out of order. Only the last 50 are kept.
    select jsonb_agg(v order by at, n) into latest from (
      select v, n, (v ->> 'at')::timestamptz as at from jsonb_array_elements(r.messages || m) with ordinality as e (v, n) order by 3 desc, 2 desc limit 50) t;
    update public.requests q set messages = latest, last_message = p_id, reading = null,
      phone = coalesce(nullif(p_phone, ''), q.phone), name = coalesce(nullif(p_name, ''), q.name)
    where q.id = r.id returning * into r;
  else
    insert into public.requests (sender, phone, name, messages, last_message) values (p_sender, p_phone, p_name, jsonb_build_array(m), p_id) returning * into r;
  end if;
  return next r;
end $$;

-- Sets a request aside, or puts it back.
create function public.set_request_waiting(p_id uuid, p_waiting boolean) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare r public.requests;
begin
  if not private.is_office() then raise exception 'You do not have access to WhatsApp messages' using errcode = '42501'; end if;
  select * into r from public.requests where id = p_id for update;
  if not found then raise exception 'That message no longer exists' using errcode = '22023'; end if;
  if r.status = 'ordered' then raise exception 'Someone has already added that order' using errcode = '22023'; end if;
  if p_waiting and exists (select 1 from public.requests q where q.sender = r.sender and q.status = 'waiting' and q.id <> p_id) then
    raise exception 'They have sent something newer, and it is already waiting' using errcode = '22023';
  end if;
  update public.requests set status = case when p_waiting then 'waiting' else 'dismissed' end where id = p_id returning * into r;
  return r;
end $$;

-- An order made from a request has the same id, so saving it settles the request in the same step and can never add it twice.
create function private.settle_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin update public.requests set status = 'ordered' where id = new.id; return null; end $$;
create trigger settle_request after insert on public.orders for each row execute function private.settle_request();

alter table public.requests enable row level security;
revoke all on public.requests from public, anon, authenticated;
revoke all on private.whatsapp_seen from public, anon, authenticated;
grant select on public.requests to authenticated;
grant all on public.requests to service_role;
create policy "office reads WhatsApp requests" on public.requests for select to authenticated using ((select private.is_office()));
revoke all on function public.receive_whatsapp(text, text, text, text, text, text, timestamptz), public.set_request_waiting(uuid, boolean), private.touch(), private.settle_request() from public, anon, authenticated;
grant execute on function public.receive_whatsapp(text, text, text, text, text, text, timestamptz) to service_role;
grant execute on function public.set_request_waiting(uuid, boolean) to authenticated;
alter publication supabase_realtime add table public.requests;

-- The nightly copy now holds these too.
do $$ declare was text := pg_get_functiondef('private.take_snapshot()'::regprocedure); part text := '''deliveries'', (select coalesce(jsonb_agg(t), ''[]'') from public.deliveries t)'; begin
  if position(part in was) = 0 then raise exception 'The snapshot function is not as expected'; end if;
  execute replace(was, part, part || ',
    ''requests'', (select coalesce(jsonb_agg(t), ''[]'') from public.requests t)');
end $$;
