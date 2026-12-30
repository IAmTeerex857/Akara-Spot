-- One gentle reminder for people who stop halfway, a page where customers fill in their order, and one switch for who is answering.

alter table public.requests
  -- The secret part of the customer's own order page. It works only while the chat is open.
  add column page uuid not null default gen_random_uuid(),
  add column reminded_at timestamptz;
create unique index requests_page on public.requests (page);

-- Reminders ------------------------------------------------------------------

-- People who chose something, then went quiet for an hour. Never at night, and never after WhatsApp's own 24 hours.
create function private.due_reminders() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select q.id from public.requests q, public.settings s
  where s.replies_on and extract(hour from now() at time zone 'Asia/Famagusta') between 9 and 22
    and q.status = 'chatting' and not q.human and q.reminded_at is null
    and (q.busy_until is null or q.busy_until < now()) and q.updated_at < now() - interval '1 hour'
    and (coalesce(jsonb_array_length(q.cart -> 'items'), 0) > 0 or q.cart ? 'asking')
    and (select max((m ->> 'at')::timestamptz) from jsonb_array_elements(q.messages) m where not coalesce((m ->> 'out')::boolean, false)) > now() - interval '23 hours' $$;

-- Marked before sending, so nobody is ever reminded twice.
create function public.claim_reminders() returns setof public.requests
language sql security definer set search_path = '' as $$
  update public.requests set reminded_at = now() where id in (select private.due_reminders()) and reminded_at is null returning * $$;

create extension if not exists pg_net;
-- Wakes the app only when there is someone to remind. The secret lives in the vault, not here.
create function private.send_reminders() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select private.due_reminders()) then
    perform net.http_post(url := 'https://akaraspot.xyz/api/remind', body := '{}'::jsonb, timeout_milliseconds := 30000,
      headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'akara_cron')));
  end if;
end $$;
select cron.schedule('akara-reminders', '*/10 * * * *', 'select private.send_reminders()');

-- The order page -------------------------------------------------------------

-- Takes an order from the page, once. Nothing comes back while a reply is being worked out, or when it was already placed or closed.
create function public.place_from_page(p_page uuid, p_cart jsonb) returns setof public.requests
language sql security definer set search_path = '' as $$
  update public.requests set cart = p_cart, status = 'waiting', notified_at = null
  where page = p_page and status in ('chatting', 'waiting') and not coalesce((cart ->> 'placed')::boolean, false) and (busy_until is null or busy_until < now())
  returning * $$;

-- Who is answering -----------------------------------------------------------

create function public.set_request_helper(p_id uuid, p_on boolean) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare r public.requests;
begin
  if not private.is_office() then raise exception 'You do not have access to WhatsApp messages' using errcode = '42501'; end if;
  select * into r from public.requests where id = p_id for update;
  if not found then raise exception 'That chat no longer exists' using errcode = '22023'; end if;
  if r.status not in ('chatting', 'waiting') then raise exception 'That chat has ended' using errcode = '22023'; end if;
  if not p_on then
    update public.requests set human = true, status = 'waiting' where id = p_id returning * into r;
    return r;
  end if;
  if not (select replies_on from public.settings) then raise exception 'Automatic replies are off in Settings' using errcode = '22023'; end if;
  update public.requests q set human = false,
    -- An order they already sent still waits for the office.
    status = case when coalesce((q.cart ->> 'placed')::boolean, false) then 'waiting' else 'chatting' end,
    cart = q.cart - 'need' - 'order',
    -- What a person has already answered is not answered again.
    messages = (select jsonb_agg(case when coalesce((v ->> 'out')::boolean, false) then v else v || '{"seen": true}' end order by n) from jsonb_array_elements(q.messages) with ordinality as e (v, n))
  where q.id = p_id returning * into r;
  return r;
end $$;

revoke all on function private.due_reminders(), private.send_reminders(), public.claim_reminders(), public.place_from_page(uuid, jsonb), public.set_request_helper(uuid, boolean) from public, anon, authenticated;
grant execute on function public.claim_reminders(), public.place_from_page(uuid, jsonb) to service_role;
grant execute on function public.set_request_helper(uuid, boolean) to authenticated;
