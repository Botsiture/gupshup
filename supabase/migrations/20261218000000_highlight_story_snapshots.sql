-- Preserve the media and text chosen for each highlight even when its source story is deleted or expires.
ALTER TABLE public.highlights
  ADD COLUMN IF NOT EXISTS cover_bg text NOT NULL DEFAULT '';

ALTER TABLE public.highlight_stories
  ADD COLUMN IF NOT EXISTS story_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS story_type text NOT NULL DEFAULT 'image',
  ADD COLUMN IF NOT EXISTS story_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS story_bg text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS story_created_at timestamptz NOT NULL DEFAULT now();

-- Backfill existing highlights before removing the source-story cascade.
UPDATE public.highlight_stories AS hs
SET story_url = s.url,
    story_type = s.type,
    story_text = s.text,
    story_bg = s.bg,
    story_created_at = s.created_at
FROM public.stories AS s
WHERE s.id = hs.story_id;

UPDATE public.highlights AS h
SET cover_bg = COALESCE((
  SELECT hs.story_bg
  FROM public.highlight_stories AS hs
  WHERE hs.highlight_id = h.id
  ORDER BY hs.story_id
  LIMIT 1
), '')
WHERE h.cover_bg = '';

-- story_id remains as a stable source ID, but deleting a story must not delete its highlight snapshot.
ALTER TABLE public.highlight_stories
  DROP CONSTRAINT IF EXISTS highlight_stories_story_id_fkey;
