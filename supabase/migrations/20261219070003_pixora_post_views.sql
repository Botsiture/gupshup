create table if not exists public.post_views (
  post_id integer not null references public.posts(id) on delete cascade,
  user_id integer not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_views_user_idx on public.post_views(user_id);
alter table public.post_views enable row level security;
