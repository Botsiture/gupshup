-- Track highlight views and likes independently from expiring source stories.
CREATE TABLE IF NOT EXISTS public.highlight_story_views (
  highlight_id integer NOT NULL REFERENCES public.highlights(id) ON DELETE CASCADE,
  story_id integer NOT NULL,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  liked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (highlight_id, story_id, user_id)
);
ALTER TABLE public.highlight_story_views ENABLE ROW LEVEL SECURITY;