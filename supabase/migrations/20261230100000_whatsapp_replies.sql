-- WhatsApp answers customers by itself: menu, delivery, payment, and updates once someone in the office has approved the order.

-- What the owner decides about it. The bank details are typed in Settings and never kept in the code.
alter table public.settings
  add column replies_on boolean not null default false,
  add column areas jsonb not null default '[
    {"id": "centre", "name": "City centre", "places": "Old city, Köşklüçiftlik, Kumsal, Yenişehir", "fee": 50},
    {"id": "ortakoy", "name": "Ortaköy, Taşkınköy", "places": "Also Göçmenköy and Küçük Kaymaklı", "fee": 70},
    {"id": "hamitkoy", "name": "Hamitköy, Yenikent", "places": "Also Metehan", "fee": 90},
    {"id": "gonyeli", "name": "Gönyeli, Near East Uni", "places": "Gönyeli and Near East University (YDÜ)", "fee": 120},
    {"id": "haspolat", "name": "Haspolat, CIU", "places": "Cyprus International University (UKÜ)", "fee": 120},
    {"id": "alaykoy", "name": "Alayköy", "places": "", "fee": 170},
    {"id": "girne", "name": "Girne", "places": "Kyrenia town", "fee": 400}
  ]' check (jsonb_typeof(areas) = 'array' and jsonb_array_length(areas) <= 9),
  add column bank text not null default '' check (length(bank) <= 400);
grant update (replies_on, areas, bank) on public.settings to authenticated;

-- "chatting" is someone still choosing. It becomes "waiting" when they place the order or need a person.
alter table public.requests drop constraint requests_status_check;
alter table public.requests add constraint requests_status_check check (status in ('chatting', 'waiting', 'ordered', 'dismissed'));
alter table public.requests
  -- What they have chosen so far.
  add column cart jsonb,
  -- Someone in the office is answering, so nothing is sent by itself.
  add column human boolean not null default false,
  -- One reply is worked out at a time.
  add column busy_until timestamptz;
drop index public.requests_one_waiting;
create unique index requests_one_open on public.requests (sender) where status in ('chatting', 'waiting');
create index requests_sender on public.requests (sender, created_at desc);

-- Messages now also hold { pick, media, place, out, seen, failed }. The old version stays until the new release is live.
create function public.receive_whatsapp(p_id text, p_sender text, p_phone text, p_name text, p_kind text, p_text text, p_at timestamptz, p_more jsonb)
returns setof public.requests
language plpgsql security definer set search_path = '' as $$
declare r public.requests; m jsonb := coalesce(p_more, '{}') || jsonb_build_object('id', p_id, 'kind', p_kind, 'text', p_text, 'at', p_at); latest jsonb; answering boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('whatsapp:' || p_sender, 0));
  delete from private.whatsapp_seen where seen_at < now() - interval '30 days';
  insert into private.whatsapp_seen (id) values (p_id) on conflict do nothing;
  if not found then return; end if;
  select s.replies_on into answering from public.settings s;
  select * into r from public.requests q where q.sender = p_sender and q.status in ('chatting', 'waiting') for update;
  -- A chat left alone for a day starts again.
  if found and r.status = 'chatting' and r.updated_at < now() - interval '1 day' then
    update public.requests q set status = 'dismissed', busy_until = null where q.id = r.id;
    r := null;
  end if;
  if r.id is not null then
    -- Messages can arrive out of order. Only the last 80 are kept.
    select jsonb_agg(v order by at, n) into latest from (
      select v, n, (v ->> 'at')::timestamptz as at from jsonb_array_elements(r.messages || m) with ordinality as e (v, n) order by 3 desc, 2 desc limit 80) t;
    update public.requests q set messages = latest, last_message = p_id, reading = null,
      status = case when answering then q.status else 'waiting' end,
      phone = coalesce(nullif(p_phone, ''), q.phone), name = coalesce(nullif(p_name, ''), q.name)
    where q.id = r.id returning * into r;
  else
    insert into public.requests (sender, phone, name, messages, last_message, status) values (p_sender, p_phone, p_name, jsonb_build_array(m), p_id, case when answering then 'chatting' else 'waiting' end) returning * into r;
  end if;
  return next r;
end $$;

-- Takes the turn to answer. Returns nothing while another reply is being worked out.
create function public.claim_request(p_id uuid) returns setof public.requests
language sql security definer set search_path = '' as $$
  update public.requests set busy_until = now() + interval '55 seconds' where id = p_id and (busy_until is null or busy_until < now()) returning * $$;

-- Saves one step of a chat: which messages were dealt with, what we sent, and what was chosen. Never reopens a request someone has dealt with.
create function public.move_request(p_id uuid, p_seen text[] default '{}', p_out jsonb default '[]', p_cart jsonb default null, p_status text default null, p_human boolean default null, p_release boolean default false)
returns setof public.requests
language plpgsql security definer set search_path = '' as $$
declare r public.requests; list jsonb; live boolean;
begin
  select * into r from public.requests where id = p_id for update;
  if not found then return; end if;
  live := r.status in ('chatting', 'waiting');
  select coalesce(jsonb_agg(case when v ->> 'id' = any (p_seen) then v || '{"seen": true}' else v end order by n), '[]') into list
  from jsonb_array_elements(r.messages || p_out) with ordinality as e (v, n);
  if jsonb_array_length(list) > 80 then
    select jsonb_agg(v order by n) into list from jsonb_array_elements(list) with ordinality as e (v, n) where n > jsonb_array_length(list) - 80;
  end if;
  update public.requests q set messages = list,
    cart = case when live then coalesce(p_cart, q.cart) else q.cart end,
    status = case when live then coalesce(p_status, q.status) else q.status end,
    human = case when live then coalesce(p_human, q.human) else q.human end,
    -- Placing it again after a change is announced again.
    notified_at = case when live and p_status = 'chatting' then null else q.notified_at end,
    busy_until = case when p_release then null else q.busy_until end
  where q.id = p_id returning * into r;
  return next r;
end $$;

-- WhatsApp says later that something we sent did not arrive.
create function public.fail_whatsapp(p_message text, p_code text) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.requests q set messages = (select jsonb_agg(case when v ->> 'id' = p_message then v || jsonb_build_object('failed', left(p_code, 20)) else v end order by o) from jsonb_array_elements(q.messages) with ordinality as e (v, o))
  where q.messages @> jsonb_build_array(jsonb_build_object('id', p_message, 'out', true));
  get diagnostics n = row_count;
  return n;
end $$;

-- Sets a request aside, puts it back, or takes a chat over.
create or replace function public.set_request_waiting(p_id uuid, p_waiting boolean) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare r public.requests;
begin
  if not private.is_office() then raise exception 'You do not have access to WhatsApp messages' using errcode = '42501'; end if;
  select * into r from public.requests where id = p_id for update;
  if not found then raise exception 'That message no longer exists' using errcode = '22023'; end if;
  if r.status = 'ordered' then raise exception 'Someone has already added that order' using errcode = '22023'; end if;
  if p_waiting and exists (select 1 from public.requests q where q.sender = r.sender and q.status in ('chatting', 'waiting') and q.id <> p_id) then
    raise exception 'They have sent something newer, and it is already here' using errcode = '22023';
  end if;
  update public.requests set status = case when p_waiting then 'waiting' else 'dismissed' end, human = human or (p_waiting and r.status = 'chatting') where id = p_id returning * into r;
  return r;
end $$;

-- An order can still be changed by the customer until the office approves it.
create or replace function private.settle_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.requests where id = new.id and status = 'chatting') then
    raise exception 'They are changing this order. Wait for them to send it again, or take over the chat' using errcode = '22023';
  end if;
  update public.requests set status = 'ordered' where id = new.id;
  return null;
end $$;

-- Orders that go out to someone --------------------------------------------------

alter table public.orders
  -- Part of the total.
  add column fee integer not null default 0 check (fee between 0 and 100000),
  -- { how, area, address, map, phone, pay }
  add column delivery jsonb check (delivery is null or (jsonb_typeof(delivery) = 'object' and length(delivery::text) <= 2000)),
  -- What the customer has been told. Set by the server when it tells them.
  add column stage text check (stage in ('confirmed', 'sent', 'done'));

-- The same function with a delivery fee and where to bring it. Left out, both stay as they were.
do $$ declare was text := pg_get_functiondef('public.save_order(uuid,text,uuid,text,date,jsonb,text)'::regprocedure); now_ text := was; pair text[]; begin
  foreach pair slice 1 in array array[
    array['p_payment text)', 'p_payment text, p_fee integer DEFAULT NULL, p_delivery jsonb DEFAULT NULL)'],
    array[E'  if total > 2000000000 then', E'  if p_fee is not null and p_fee not between 0 and 100000 then raise exception ''The delivery fee is not valid'' using errcode = ''22023''; end if;\n  if total > 2000000000 then'],
    array[E'  prior := coalesce(row.payments', E'  charge := coalesce(p_fee, row.fee, 0); total := total + charge;\n  prior := coalesce(row.payments'],
    array['row public.orders;', 'row public.orders; charge integer;'],
    array['total, payment, payments)', 'total, payment, payments, fee, delivery)'],
    array['p_payment, pays)', 'p_payment, pays, charge, coalesce(p_delivery, row.delivery))'],
    array['payments = excluded.payments', 'payments = excluded.payments, fee = excluded.fee, delivery = excluded.delivery']
  ] loop
    if (length(now_) - length(replace(now_, pair[1], ''))) / length(pair[1]) <> 1 then raise exception 'save_order is not as expected near: %', pair[1]; end if;
    now_ := replace(now_, pair[1], pair[2]);
  end loop;
  drop function public.save_order(uuid, text, uuid, text, date, jsonb, text);
  execute now_;
end $$;
revoke all on function public.save_order(uuid, text, uuid, text, date, jsonb, text, integer, jsonb) from public, anon;
grant execute on function public.save_order(uuid, text, uuid, text, date, jsonb, text, integer, jsonb) to authenticated;

-- Paying a link now also says which order, so the customer can be thanked.
drop function public.settle_payment_link(text);
create function public.settle_payment_link(p_checkout text)
returns table (outcome text, party text, lira integer, naira integer, credited integer, order_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare l public.payment_links; o public.orders; owed integer; credit integer;
begin
  select * into l from public.payment_links k where k.checkout_id = p_checkout for update;
  if not found then return query select 'unknown', null::text, null::integer, null::integer, null::integer, null::uuid; return; end if;
  select * into o from public.orders k where k.id = l.order_id for update;
  if l.paid_at is not null then return query select 'already', o.party, l.lira, l.naira, l.credited, o.id; return; end if;
  owed := case when o.payment = 'paid' or o.deleted_at is not null then 0 else greatest(0, o.total - private.paid_on(o.payments)) end;
  credit := least(l.lira, owed);
  if credit > 0 then
    update public.orders k set
      payments = o.payments || jsonb_build_array(jsonb_build_object('id', l.id, 'amount', credit, 'date', (now() at time zone 'Asia/Famagusta')::date, 'by', null, 'via', 'link')),
      payment = case when credit = owed then 'paid' else 'pending' end
    where k.id = o.id;
  end if;
  update public.payment_links k set paid_at = now(), credited = credit where k.id = l.id;
  return query select case when credit < l.lira then 'extra' else 'settled' end, o.party, l.lira, l.naira, credit, o.id;
end $$;

revoke all on function public.receive_whatsapp(text, text, text, text, text, text, timestamptz, jsonb), public.claim_request(uuid), public.move_request(uuid, text[], jsonb, jsonb, text, boolean, boolean), public.fail_whatsapp(text, text), public.settle_payment_link(text), private.settle_request() from public, anon, authenticated;
grant execute on function public.receive_whatsapp(text, text, text, text, text, text, timestamptz, jsonb), public.claim_request(uuid), public.move_request(uuid, text[], jsonb, jsonb, text, boolean, boolean), public.fail_whatsapp(text, text), public.settle_payment_link(text) to service_role;
