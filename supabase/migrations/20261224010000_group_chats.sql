-- Pinclips multi-member group conversations.
CREATE TABLE IF NOT EXISTS public.group_conversations (
  id serial PRIMARY KEY,
  title text NOT NULL DEFAULT '',
  avatar_url text,
  created_by integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS group_conversations_created_idx
  ON public.group_conversations(created_by, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.group_members (
  group_id integer NOT NULL REFERENCES public.group_conversations(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX IF NOT EXISTS group_members_user_idx ON public.group_members(user_id, group_id);

CREATE TABLE IF NOT EXISTS public.group_messages (
  id serial PRIMARY KEY,
  group_id integer NOT NULL REFERENCES public.group_conversations(id) ON DELETE CASCADE,
  sender_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text','image','video','post','audio')),
  body text NOT NULL DEFAULT '',
  media_url text,
  post_id integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS group_messages_group_idx ON public.group_messages(group_id, id);

CREATE TABLE IF NOT EXISTS public.group_message_reactions (
  message_id integer NOT NULL REFERENCES public.group_messages(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.group_message_reads (
  message_id integer NOT NULL REFERENCES public.group_messages(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);
CREATE INDEX IF NOT EXISTS group_message_reads_user_idx ON public.group_message_reads(user_id, message_id);

ALTER TABLE public.group_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_message_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.group_conversations, public.group_members, public.group_messages,
  public.group_message_reactions, public.group_message_reads FROM anon, authenticated;
