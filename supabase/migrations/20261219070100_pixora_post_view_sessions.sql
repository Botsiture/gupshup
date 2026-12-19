alter table public.post_views
  add column if not exists session_id uuid;

update public.post_views
set session_id = gen_random_uuid()
where session_id is null;

alter table public.post_views
  alter column session_id set default gen_random_uuid(),
  alter column session_id set not null;

alter table public.post_views
  drop constraint if exists post_views_pkey;

alter table public.post_views
  add constraint post_views_pkey primary key (session_id);

create index if not exists post_views_post_idx on public.post_views(post_id);
