-- Akara Spot: tables, roles, business rules, live updates and daily snapshots.
-- Access is decided here, not in the interface. Three roles: owner, staff, driver.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create type public.app_role as enum ('owner', 'staff', 'driver');

-- People ---------------------------------------------------------------------

create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  phone text not null default '' check (length(phone) <= 40),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- One row per login. Without an active row here, a login can see nothing.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  email text not null,
  role public.app_role not null,
  driver_id uuid references public.drivers (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint drivers_need_a_driver check (role <> 'driver' or driver_id is not null)
);

create table public.settings (
  id boolean primary key default true check (id),
  staff_see_financials boolean not null default false
);
insert into public.settings default values;

create function private.role() returns public.app_role
language sql stable security definer set search_path = '' as
$$ select p.role from public.profiles p where p.id = (select auth.uid()) and p.active $$;

create function private.my_driver() returns uuid
language sql stable security definer set search_path = '' as
$$ select p.driver_id from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'driver' $$;

create function private.is_office() returns boolean
language sql stable security definer set search_path = '' as
$$ select coalesce(private.role() in ('owner', 'staff'), false) $$;

create function private.sees_money() returns boolean
language sql stable security definer set search_path = '' as
$$ select coalesce(private.role() = 'owner' or (private.role() = 'staff' and (select s.staff_see_financials from public.settings s)), false) $$;

-- Business records -----------------------------------------------------------

create table public.products (
  id text primary key,
  name text not null,
  short text not null,
  retail_price integer not null check (retail_price > 0),
  wholesale_price integer not null check (wholesale_price > 0),
  sort smallint not null
);
-- Placeholder prices: wholesale is 80% of retail until the owner sets real ones.
insert into public.products values
  ('agege', 'Agege Bread', 'Bread', 1200, 960, 1),
  ('egg', 'Egg Roll', 'Egg roll', 500, 400, 2),
  ('meat', 'Meat Pie', 'Meat pie', 800, 640, 3),
  ('sausage', 'Sausage Roll', 'Sausage', 400, 320, 4),
  ('fish', 'Fish Roll', 'Fish roll', 400, 320, 5);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  phone text not null default '' check (length(phone) <= 40),
  notes text not null default '' check (length(notes) <= 500),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.markets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 160),
  contact text not null default '' check (length(contact) <= 120),
  phone text not null default '' check (length(phone) <= 40),
  location text not null default '' check (length(location) <= 160),
  terms text not null default 'Cash on delivery' check (terms in ('Cash on delivery', 'Weekly credit', 'Consignment')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  description text not null check (length(btrim(description)) between 1 and 200),
  category text not null check (category in ('Ingredients', 'Packaging', 'Labor', 'Utilities', 'Transport', 'Other')),
  amount integer not null check (amount between 1 and 999999999),
  date date not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.routes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  area text not null default '' check (length(area) <= 120),
  driver_id uuid references public.drivers (id) on delete set null,
  stops jsonb not null check (jsonb_typeof(stops) = 'array' and jsonb_array_length(stops) between 1 and 200),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Written only through save_order() and record_payment().
create table public.orders (
  id uuid primary key,
  channel text not null check (channel in ('walk-in', 'direct', 'market')),
  party_id uuid,
  party text not null check (length(party) between 1 and 160),
  date date not null,
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  total integer not null check (total >= 0),
  payment text not null check (payment in ('paid', 'pending')),
  payments jsonb not null default '[]' check (jsonb_typeof(payments) = 'array'),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.deliveries (
  id uuid primary key,
  date date not null,
  driver_id uuid not null references public.drivers (id),
  driver_name text not null,
  route text not null check (length(route) between 1 and 120),
  stops jsonb not null check (jsonb_typeof(stops) = 'array' and jsonb_array_length(stops) between 1 and 200),
  stores_planned integer not null,
  stores_delivered integer not null check (stores_delivered > 0),
  total_units integer not null,
  units_by_product jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index orders_live on public.orders (date desc, created_at desc) where deleted_at is null;
create index expenses_live on public.expenses (date desc, created_at desc) where deleted_at is null;
create index deliveries_live on public.deliveries (date desc, created_at desc) where deleted_at is null;
create index deliveries_driver on public.deliveries (driver_id);
create index routes_driver on public.routes (driver_id);
create index profiles_driver on public.profiles (driver_id);

-- Who and when, stamped here so nobody can fake it. Only the owner deletes or restores.
create function private.stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
    new.deleted_at := null;
    return new;
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  -- The database itself clears this when a login is removed. Nobody signed in can change it.
  if auth.uid() is not null then new.created_by := old.created_by; end if;
  if new.deleted_at is distinct from old.deleted_at then
    if auth.uid() is not null and private.role() is distinct from 'owner' then
      raise exception 'Only the owner can delete or restore records' using errcode = '42501';
    end if;
    if new.deleted_at is not null then new.deleted_at := now(); end if;
  end if;
  return new;
end $$;

-- Works out a run's totals from its stores. Skipped stores never count.
create function private.sum_run() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s jsonb; k text; v jsonb; clean jsonb := '[]'; kept jsonb; units jsonb := '{}'; q integer; done integer := 0; n integer := 0;
begin
  if tg_op = 'UPDATE' and new.stops = old.stops and new.driver_id = old.driver_id then
    return new;
  end if;
  select d.name into new.driver_name from public.drivers d where d.id = new.driver_id;
  if new.driver_name is null then raise exception 'Choose the driver' using errcode = '22023'; end if;
  if new.date > (now() at time zone 'Africa/Lagos')::date + 1 then raise exception 'The date is in the future' using errcode = '22023'; end if;
  for s in select * from jsonb_array_elements(new.stops) loop
    if length(btrim(coalesce(s ->> 'name', ''))) not between 1 and 160 then raise exception 'Every store needs a name' using errcode = '22023'; end if;
    kept := '{}';
    for k, v in select * from jsonb_each(case when jsonb_typeof(s -> 'items') = 'object' then s -> 'items' else '{}' end) loop
      if jsonb_typeof(v) <> 'number' or not exists (select 1 from public.products p where p.id = k) then raise exception 'That product or quantity is not valid' using errcode = '22023'; end if;
      if (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric) or (v #>> '{}')::numeric not between 0 and 9999 then raise exception 'Quantities are whole numbers up to 9,999' using errcode = '22023'; end if;
      q := (v #>> '{}')::numeric::integer;
      if q > 0 then
        kept := kept || jsonb_build_object(k, q);
        if s -> 'delivered' = 'true' then
          units := units || jsonb_build_object(k, coalesce((units ->> k)::integer, 0) + q);
          n := n + q;
        end if;
      end if;
    end loop;
    if s -> 'delivered' = 'true' then done := done + 1; end if;
    clean := clean || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('name', btrim(s ->> 'name'), 'marketId', s ->> 'marketId', 'delivered', coalesce(s -> 'delivered' = 'true', false), 'items', kept)));
  end loop;
  if done = 0 then raise exception 'Tick at least one store as delivered' using errcode = '22023'; end if;
  new.stops := clean;
  new.stores_planned := jsonb_array_length(clean);
  new.stores_delivered := done;
  new.total_units := n;
  new.units_by_product := units;
  return new;
end $$;

create trigger sum_run before insert or update on public.deliveries for each row execute function private.sum_run();
do $$ declare t text; begin
  foreach t in array array['drivers', 'customers', 'markets', 'expenses', 'routes', 'orders', 'deliveries'] loop
    execute format('create trigger stamp before insert or update on public.%I for each row execute function private.stamp()', t);
  end loop;
end $$;

-- Orders ---------------------------------------------------------------------

create function private.paid_on(payments jsonb) returns integer
language sql immutable set search_path = '' as
$$ select coalesce(sum((p ->> 'amount')::integer), 0)::integer from jsonb_array_elements(payments) p $$;

-- Creates or edits an order. The total is worked out here, and payments are kept in step:
-- paid means they add up to the total, pending keeps earlier part payments.
create function public.save_order(p_id uuid, p_channel text, p_party_id uuid, p_party text, p_date date, p_items jsonb, p_payment text)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  i jsonb; prod public.products; q numeric; price numeric; items jsonb := '[]'; total bigint := 0; seen text[] := '{}';
  prior jsonb; paid integer; pays jsonb; name text := btrim(coalesce(p_party, '')); pid uuid := p_party_id; row public.orders;
  day date := (now() at time zone 'Africa/Lagos')::date;
begin
  if not private.is_office() then raise exception 'You do not have access to orders' using errcode = '42501'; end if;
  if p_channel is null or p_channel not in ('walk-in', 'direct', 'market') then raise exception 'Choose a channel' using errcode = '22023'; end if;
  if p_payment is null or p_payment not in ('paid', 'pending') then raise exception 'Choose paid or pending' using errcode = '22023'; end if;
  if p_date is null or p_date > day + 1 then raise exception 'Pick a date that is not in the future' using errcode = '22023'; end if;
  if name = '' then
    if p_channel = 'market' then raise exception 'Choose or type the market this order is for' using errcode = '22023'; end if;
    name := case p_channel when 'walk-in' then 'Walk-in' else 'Direct customer' end;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Add at least one product' using errcode = '22023'; end if;
  for i in select * from jsonb_array_elements(p_items) loop
    select * into prod from public.products where id = i ->> 'productId';
    if not found or prod.id = any (seen) then raise exception 'That product is not valid' using errcode = '22023'; end if;
    if jsonb_typeof(i -> 'qty') is distinct from 'number' or jsonb_typeof(i -> 'unitPrice') is distinct from 'number' then raise exception 'Quantities and prices must be numbers' using errcode = '22023'; end if;
    q := (i ->> 'qty')::numeric; price := (i ->> 'unitPrice')::numeric;
    if q <> trunc(q) or q not between 1 and 9999 then raise exception 'Quantities are whole numbers from 1 to 9,999' using errcode = '22023'; end if;
    if price <> trunc(price) or price not between 0 and 9999999 then raise exception 'Prices are whole naira' using errcode = '22023'; end if;
    seen := seen || prod.id;
    total := total + (q * price)::bigint;
    items := items || jsonb_build_array(jsonb_build_object('productId', prod.id, 'name', prod.name, 'qty', q::integer, 'unitPrice', price::integer));
  end loop;
  if jsonb_array_length(items) = 0 then raise exception 'Add at least one product with a quantity above zero' using errcode = '22023'; end if;
  if total > 2000000000 then raise exception 'That total is too large' using errcode = '22023'; end if;
  -- Keep the link only when it points at a real customer or market.
  if pid is not null and not (case when p_channel = 'market' then exists (select 1 from public.markets m where m.id = pid) else exists (select 1 from public.customers c where c.id = pid) end) then pid := null; end if;

  select * into row from public.orders where id = p_id for update;
  if found and row.deleted_at is not null then raise exception 'That order was deleted' using errcode = '22023'; end if;
  prior := coalesce(row.payments, '[]'); paid := private.paid_on(prior);
  if p_payment = 'paid' then
    pays := case
      when paid = total then prior
      when paid < total then prior || jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'amount', total - paid, 'date', day, 'by', auth.uid()))
      else jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'amount', total, 'date', day, 'by', auth.uid())) end;
  else
    pays := case when paid < total then prior else '[]' end;
  end if;

  insert into public.orders as o (id, channel, party_id, party, date, items, total, payment, payments)
  values (p_id, p_channel, pid, name, p_date, items, total, p_payment, pays)
  on conflict (id) do update set channel = excluded.channel, party_id = excluded.party_id, party = excluded.party, date = excluded.date,
    items = excluded.items, total = excluded.total, payment = excluded.payment, payments = excluded.payments
  returning o.* into row;
  return row;
end $$;

-- Adds a payment. The row is locked, so two people cannot both collect the same balance.
create function public.record_payment(p_order uuid, p_payment uuid, p_amount integer)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare row public.orders; owed integer;
begin
  if not private.is_office() then raise exception 'You do not have access to orders' using errcode = '42501'; end if;
  select * into row from public.orders where id = p_order and deleted_at is null for update;
  if not found then raise exception 'That order no longer exists' using errcode = '22023'; end if;
  -- A retry of a payment that already went through changes nothing.
  if exists (select 1 from jsonb_array_elements(row.payments) p where p ->> 'id' = p_payment::text) then return row; end if;
  owed := case when row.payment = 'paid' then 0 else row.total - private.paid_on(row.payments) end;
  if p_amount is null or p_amount < 1 then raise exception 'Enter an amount above zero' using errcode = '22023'; end if;
  if p_amount > owed then raise exception 'Only ₦% is still owed', to_char(owed, 'FM999,999,999,990') using errcode = '22023'; end if;
  update public.orders o set
    payments = o.payments || jsonb_build_array(jsonb_build_object('id', p_payment, 'amount', p_amount, 'date', (now() at time zone 'Africa/Lagos')::date, 'by', auth.uid())),
    payment = case when p_amount = owed then 'paid' else 'pending' end
  where o.id = p_order returning o.* into row;
  return row;
end $$;

-- Access ---------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.role(), private.my_driver(), private.is_office(), private.sees_money() to authenticated;
grant execute on function public.save_order, public.record_payment to authenticated;
grant all on all tables in schema public to service_role;
grant select on all tables in schema public to authenticated;
grant insert, update on public.customers, public.markets, public.expenses, public.drivers, public.routes to authenticated;
grant insert on public.deliveries to authenticated;
grant update (deleted_at) on public.orders, public.deliveries to authenticated;
grant update (retail_price, wholesale_price) on public.products to authenticated;
grant update (staff_see_financials) on public.settings to authenticated;

do $$ declare t text; begin
  foreach t in array array['profiles', 'settings', 'products', 'drivers', 'customers', 'markets', 'expenses', 'routes', 'orders', 'deliveries'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy "own profile, or all for the owner" on public.profiles for select to authenticated using (id = (select auth.uid()) or (select private.role()) = 'owner');

create policy "signed-in people read settings" on public.settings for select to authenticated using ((select private.role()) is not null);
create policy "owner changes settings" on public.settings for update to authenticated using ((select private.role()) = 'owner') with check ((select private.role()) = 'owner');

create policy "signed-in people read products" on public.products for select to authenticated using ((select private.role()) is not null);
create policy "owner changes prices" on public.products for update to authenticated using ((select private.role()) = 'owner') with check ((select private.role()) = 'owner');

create policy "office reads drivers, a driver reads their own" on public.drivers for select to authenticated using ((select private.is_office()) or id = (select private.my_driver()));
create policy "office reads routes, a driver reads their own" on public.routes for select to authenticated using ((select private.is_office()) or driver_id = (select private.my_driver()));
create policy "office reads customers" on public.customers for select to authenticated using ((select private.is_office()));
create policy "office reads markets" on public.markets for select to authenticated using ((select private.is_office()));
create policy "office reads orders" on public.orders for select to authenticated using ((select private.is_office()));
create policy "money viewers read expenses, staff read the ones they added" on public.expenses for select to authenticated
  using ((select private.sees_money()) or ((select private.is_office()) and created_by = (select auth.uid())));

do $$ declare t text; begin
  foreach t in array array['drivers', 'customers', 'markets', 'routes'] loop
    execute format('create policy "office adds" on public.%I for insert to authenticated with check ((select private.is_office()))', t);
    execute format('create policy "office edits" on public.%I for update to authenticated using ((select private.is_office())) with check ((select private.is_office()))', t);
  end loop;
end $$;
create policy "office adds" on public.expenses for insert to authenticated with check ((select private.is_office()));
create policy "office edits what it can read" on public.expenses for update to authenticated
  using ((select private.sees_money()) or ((select private.is_office()) and created_by = (select auth.uid()))) with check ((select private.is_office()));

create policy "owner deletes and restores orders" on public.orders for update to authenticated using ((select private.role()) = 'owner') with check ((select private.role()) = 'owner');

create policy "office reads runs, a driver reads their own" on public.deliveries for select to authenticated using ((select private.is_office()) or driver_id = (select private.my_driver()));
create policy "office logs any run, a driver logs their own" on public.deliveries for insert to authenticated with check ((select private.is_office()) or driver_id = (select private.my_driver()));
create policy "owner deletes and restores runs" on public.deliveries for update to authenticated using ((select private.role()) = 'owner') with check ((select private.role()) = 'owner');

-- Live updates ---------------------------------------------------------------

alter publication supabase_realtime add table public.settings, public.products, public.drivers, public.customers, public.markets, public.expenses, public.routes, public.orders, public.deliveries;

-- Daily snapshots ------------------------------------------------------------

create extension if not exists pg_cron;

create table private.snapshots (day date primary key, taken_at timestamptz not null default now(), data jsonb not null);
alter table private.snapshots enable row level security;

create function private.take_snapshot() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.snapshots (day, data) values ((now() at time zone 'Africa/Lagos')::date, jsonb_build_object(
    'products', (select coalesce(jsonb_agg(t), '[]') from public.products t),
    'settings', (select coalesce(jsonb_agg(t), '[]') from public.settings t),
    'profiles', (select coalesce(jsonb_agg(t), '[]') from public.profiles t),
    'drivers', (select coalesce(jsonb_agg(t), '[]') from public.drivers t),
    'customers', (select coalesce(jsonb_agg(t), '[]') from public.customers t),
    'markets', (select coalesce(jsonb_agg(t), '[]') from public.markets t),
    'expenses', (select coalesce(jsonb_agg(t), '[]') from public.expenses t),
    'routes', (select coalesce(jsonb_agg(t), '[]') from public.routes t),
    'orders', (select coalesce(jsonb_agg(t), '[]') from public.orders t),
    'deliveries', (select coalesce(jsonb_agg(t), '[]') from public.deliveries t)))
  on conflict (day) do update set taken_at = now(), data = excluded.data;
  delete from private.snapshots where day < (now() at time zone 'Africa/Lagos')::date - 30;
end $$;
revoke all on function private.take_snapshot() from public, anon, authenticated;

-- 1:00 every night in Lagos.
select cron.schedule('akara-daily-snapshot', '0 0 * * *', 'select private.take_snapshot()');
