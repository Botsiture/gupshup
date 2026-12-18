CREATE TABLE IF NOT EXISTS public.call_sessions (
  id bigserial PRIMARY KEY,
  conversation_id integer NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  caller_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  callee_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('audio','video')),
  status text NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','active','rejected','ended','missed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  ended_at timestamptz,
  CHECK (caller_id <> callee_id)
);
CREATE INDEX IF NOT EXISTS call_sessions_conversation_status_idx
  ON public.call_sessions(conversation_id, status, id DESC);
CREATE INDEX IF NOT EXISTS call_sessions_callee_status_idx
  ON public.call_sessions(callee_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.call_signals (
  id bigserial PRIMARY KEY,
  call_id bigint NOT NULL REFERENCES public.call_sessions(id) ON DELETE CASCADE,
  sender_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('offer','answer','ice')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS call_signals_call_id_idx ON public.call_signals(call_id, id);

ALTER TABLE public.call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_signals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.call_sessions, public.call_signals FROM anon, authenticated;
