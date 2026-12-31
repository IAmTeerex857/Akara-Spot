-- Office staff can delete and restore orders. Everything else is still only for the owner.
create or replace function private.stamp() returns trigger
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
    if auth.uid() is not null and private.role() is distinct from 'owner' and not (tg_table_name = 'orders' and private.is_office()) then
      raise exception 'Only the owner can delete or restore records' using errcode = '42501';
    end if;
    if new.deleted_at is not null then new.deleted_at := now(); end if;
  end if;
  return new;
end $$;

drop policy "owner deletes and restores orders" on public.orders;
create policy "office deletes and restores orders" on public.orders for update to authenticated using ((select private.is_office())) with check ((select private.is_office()));
