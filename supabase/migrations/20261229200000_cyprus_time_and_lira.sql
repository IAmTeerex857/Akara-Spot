-- The business is in Lefkosa: days now start at midnight Cyprus time, and messages about money say lira.
-- Asia/Famagusta is Northern Cyprus, with its own summer time. Only these words change in the four functions.
do $$
declare f regprocedure; was text;
begin
  foreach f in array array[
    'public.save_order(uuid,text,uuid,text,date,jsonb,text)', 'public.record_payment(uuid,uuid,integer)',
    'private.take_snapshot()', 'private.sum_run()'
  ]::regprocedure[] loop
    was := pg_get_functiondef(f);
    if position('Africa/Lagos' in was) = 0 then raise exception '% does not use Lagos time', f; end if;
    execute replace(replace(replace(was, 'Africa/Lagos', 'Asia/Famagusta'), 'Only ₦%', 'Only ₺%'), 'whole naira', 'whole lira');
  end loop;
end $$;
