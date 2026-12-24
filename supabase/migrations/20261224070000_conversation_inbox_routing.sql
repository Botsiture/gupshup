-- Per-user inbox folders and message-request state for direct conversations.
CREATE TABLE IF NOT EXISTS public.conversation_inbox (
  conversation_id integer NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  folder text NOT NULL DEFAULT 'all' CHECK (folder IN ('all','general')),
  request_status text NOT NULL DEFAULT 'accepted' CHECK (request_status IN ('none','pending','accepted','declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id,user_id)
);
CREATE INDEX IF NOT EXISTS conversation_inbox_user_status_idx
  ON public.conversation_inbox(user_id,request_status,folder);

INSERT INTO public.conversation_inbox (conversation_id,user_id,folder,request_status)
SELECT c.id, participant.user_id, 'all', 'accepted'
FROM public.conversations c
CROSS JOIN LATERAL (VALUES (c.user_a),(c.user_b)) AS participant(user_id)
ON CONFLICT (conversation_id,user_id) DO NOTHING;

ALTER TABLE public.conversation_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.conversation_inbox FROM anon, authenticated;
