-- The pixora-media Edge Function reads these rows to authenticate
-- the app's sid cookie and enforce private-media visibility. It uses the
-- server-only Supabase secret key; it never writes to these tables.
GRANT SELECT ON TABLE
  public.sessions,
  public.users,
  public.blocks,
  public.follows,
  public.post_media,
  public.posts,
  public.stories,
  public.highlights,
  public.messages,
  public.conversations
TO service_role;
