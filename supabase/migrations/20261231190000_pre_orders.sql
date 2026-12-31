-- A pre-order is written down but not delivered, so it is not a sale and nobody owes for it yet. It can still be paid early.
alter table public.orders add column pre_order boolean not null default false;

-- Saving can say whether it is one. Left out, an order stays what it was.
do $$ declare was text := pg_get_functiondef('public.save_order(uuid,text,uuid,text,date,jsonb,text,integer,jsonb)'::regprocedure); now_ text := was; pair text[]; begin
  foreach pair slice 1 in array array[
    ['p_delivery jsonb DEFAULT NULL::jsonb)', 'p_delivery jsonb DEFAULT NULL::jsonb, p_pre boolean DEFAULT NULL::boolean)'],
    ['payments, fee, delivery)', 'payments, fee, delivery, pre_order)'],
    ['coalesce(p_delivery, row.delivery))', 'coalesce(p_delivery, row.delivery), coalesce(p_pre, row.pre_order, false))'],
    ['delivery = excluded.delivery', 'delivery = excluded.delivery, pre_order = excluded.pre_order']
  ] loop
    if (length(now_) - length(replace(now_, pair[1], ''))) / length(pair[1]) <> 1 then raise exception 'save_order is not as expected near: %', pair[1]; end if;
    now_ := replace(now_, pair[1], pair[2]);
  end loop;
  drop function public.save_order(uuid, text, uuid, text, date, jsonb, text, integer, jsonb);
  execute now_;
end $$;
revoke all on function public.save_order(uuid, text, uuid, text, date, jsonb, text, integer, jsonb, boolean) from public, anon;
grant execute on function public.save_order(uuid, text, uuid, text, date, jsonb, text, integer, jsonb, boolean) to authenticated;

-- Handed over: it becomes a sale today, paid or on credit. Pressing it twice changes nothing.
create function public.deliver_order(p_order uuid, p_paid boolean)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare row public.orders; owed integer; day date := (now() at time zone 'Asia/Famagusta')::date;
begin
  if not private.is_office() then raise exception 'You do not have access to orders' using errcode = '42501'; end if;
  select * into row from public.orders where id = p_order and deleted_at is null for update;
  if not found then raise exception 'That order no longer exists' using errcode = '22023'; end if;
  if not row.pre_order then return row; end if;
  owed := case when row.payment = 'paid' then 0 else greatest(0, row.total - private.paid_on(row.payments)) end;
  update public.orders o set
    pre_order = false, date = day,
    payments = case when p_paid and owed > 0 then o.payments || jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'amount', owed, 'date', day, 'by', auth.uid())) else o.payments end,
    payment = case when p_paid or owed = 0 then 'paid' else 'pending' end
  where o.id = p_order returning o.* into row;
  return row;
end $$;
revoke all on function public.deliver_order(uuid, boolean) from public, anon;
grant execute on function public.deliver_order(uuid, boolean) to authenticated;
