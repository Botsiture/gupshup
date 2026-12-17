ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS banner_url text;

CREATE TABLE IF NOT EXISTS public.close_friends (
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  friend_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id),
  CONSTRAINT close_friends_not_self CHECK (user_id <> friend_id)
);

CREATE INDEX IF NOT EXISTS close_friends_friend_idx
  ON public.close_friends (friend_id, user_id);

GRANT SELECT, INSERT, DELETE ON public.close_friends TO service_role;

ALTER TABLE public.close_friends ENABLE ROW LEVEL SECURITY;
