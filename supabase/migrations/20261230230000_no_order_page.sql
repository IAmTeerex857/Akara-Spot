-- Customers order inside the WhatsApp chat, so the pieces for a separate order page are not needed.
drop function public.place_from_page(uuid, jsonb);
drop index public.requests_page;
alter table public.requests drop column page;
