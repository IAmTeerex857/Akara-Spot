-- A Bachs payment page made for one order. Only the server reads or writes these.
create table public.payment_links (
  -- Also the id of the payment it leaves on the order.
  id uuid primary key,
  order_id uuid not null references public.orders (id),
  checkout_id text not null unique,
  url text not null,
  -- What it settles on the order, and what the customer is asked for.
  lira integer not null check (lira > 0),
  naira integer not null check (naira > 0),
  expires_at timestamptz not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  credited integer
);
create index payment_links_order on public.payment_links (order_id);
alter table public.payment_links enable row level security;
revoke all on public.payment_links from public, anon, authenticated;
grant all on public.payment_links to service_role;

-- Bachs says a link was paid. Safe to call again: the money is only counted once.
-- "extra" means more came in than the order still owed, such as when it was also paid in cash.
create function public.settle_payment_link(p_checkout text)
returns table (outcome text, party text, lira integer, naira integer, credited integer)
language plpgsql security definer set search_path = '' as $$
declare l public.payment_links; o public.orders; owed integer; credit integer;
begin
  select * into l from public.payment_links k where k.checkout_id = p_checkout for update;
  if not found then return query select 'unknown', null::text, null::integer, null::integer, null::integer; return; end if;
  select * into o from public.orders where id = l.order_id for update;
  if l.paid_at is not null then return query select 'already', o.party, l.lira, l.naira, l.credited; return; end if;
  owed := case when o.payment = 'paid' or o.deleted_at is not null then 0 else greatest(0, o.total - private.paid_on(o.payments)) end;
  credit := least(l.lira, owed);
  if credit > 0 then
    update public.orders set
      payments = o.payments || jsonb_build_array(jsonb_build_object('id', l.id, 'amount', credit, 'date', (now() at time zone 'Asia/Famagusta')::date, 'by', null, 'via', 'link')),
      payment = case when credit = owed then 'paid' else 'pending' end
    where id = o.id;
  end if;
  update public.payment_links k set paid_at = now(), credited = credit where k.id = l.id;
  return query select case when credit < l.lira then 'extra' else 'settled' end, o.party, l.lira, l.naira, credit;
end $$;
revoke all on function public.settle_payment_link(text) from public, anon, authenticated;
grant execute on function public.settle_payment_link(text) to service_role;
