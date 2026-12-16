-- Free-text details for a stock item: a short note shown on the inventory row,
-- a longer description, and the web address of its photo (link_url).
-- All optional, so existing rows and older deployed code keep working.
begin;
alter table public.products
  add column if not exists note text,
  add column if not exists description text,
  add column if not exists link_url text check (link_url ~* '^https?://');
commit;
notify pgrst, 'reload schema';
