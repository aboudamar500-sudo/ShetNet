-- Shet Net Calls System

CREATE TABLE IF NOT EXISTS public.calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  call_type text NOT NULL CHECK (call_type IN ('audio', 'video')),
  status text NOT NULL DEFAULT 'ringing'
    CHECK (status IN ('ringing', 'active', 'ended', 'rejected', 'cancelled', 'missed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  ended_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.call_participants (
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'ringing'
    CHECK (status IN ('ringing', 'accepted', 'rejected', 'left', 'missed')),
  invited_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz,
  left_at timestamptz,
  PRIMARY KEY (call_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.call_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signal_type text NOT NULL
    CHECK (signal_type IN ('offer', 'answer', 'ice_candidate')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS calls_conversation_created_idx
  ON public.calls (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS call_participants_user_status_idx
  ON public.call_participants (user_id, status);

CREATE INDEX IF NOT EXISTS call_signals_recipient_idx
  ON public.call_signals (recipient_id, call_id, created_at);

ALTER TABLE public.calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_signals ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_call_participant(p_call_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.call_participants cp
    WHERE cp.call_id = p_call_id
      AND cp.user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_call_participant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_call_participant(uuid) TO authenticated;

DROP POLICY IF EXISTS calls_participant_select ON public.calls;
CREATE POLICY calls_participant_select
  ON public.calls FOR SELECT TO authenticated
  USING (public.is_call_participant(id));

DROP POLICY IF EXISTS call_participants_select ON public.call_participants;
CREATE POLICY call_participants_select
  ON public.call_participants FOR SELECT TO authenticated
  USING (public.is_call_participant(call_id));

DROP POLICY IF EXISTS call_signals_recipient_select ON public.call_signals;
CREATE POLICY call_signals_recipient_select
  ON public.call_signals FOR SELECT TO authenticated
  USING (
    recipient_id = (SELECT auth.uid())
    AND public.is_call_participant(call_id)
  );

DROP POLICY IF EXISTS call_signals_sender_insert ON public.call_signals;
CREATE POLICY call_signals_sender_insert
  ON public.call_signals FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND sender_id <> recipient_id
    AND public.is_call_participant(call_id)
    AND EXISTS (
      SELECT 1
      FROM public.call_participants cp
      WHERE cp.call_id = call_signals.call_id
        AND cp.user_id = call_signals.recipient_id
    )
  );

REVOKE ALL ON public.calls FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.call_participants FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.call_signals FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.calls TO authenticated;
GRANT SELECT ON public.call_participants TO authenticated;
GRANT SELECT, INSERT ON public.call_signals TO authenticated;

CREATE OR REPLACE FUNCTION public.start_call(
  p_conversation_id uuid,
  p_call_type text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_is_group boolean;
  v_member_count integer;
  v_other_user uuid;
  v_call_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_call_type NOT IN ('audio', 'video') THEN
    RAISE EXCEPTION 'Invalid call type';
  END IF;

  SELECT c.is_group
  INTO v_is_group
  FROM public.conversations c
  WHERE c.id = p_conversation_id
    AND EXISTS (
      SELECT 1
      FROM public.conversation_members cm
      WHERE cm.conversation_id = c.id
        AND cm.user_id = v_user_id
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found or access denied';
  END IF;

  SELECT count(*)
  INTO v_member_count
  FROM public.conversation_members cm
  WHERE cm.conversation_id = p_conversation_id;

  IF v_member_count < 2 THEN
    RAISE EXCEPTION 'At least two participants are required';
  END IF;

  IF NOT v_is_group THEN
    IF v_member_count <> 2 THEN
      RAISE EXCEPTION 'Invalid direct conversation';
    END IF;

    SELECT cm.user_id
    INTO v_other_user
    FROM public.conversation_members cm
    WHERE cm.conversation_id = p_conversation_id
      AND cm.user_id <> v_user_id
    LIMIT 1;

    IF NOT EXISTS (
      SELECT 1
      FROM public.friendships f
      WHERE f.status = 'accepted'
        AND f.user_low_id = LEAST(v_user_id, v_other_user)
        AND f.user_high_id = GREATEST(v_user_id, v_other_user)
    ) THEN
      RAISE EXCEPTION 'Accepted friendship required';
    END IF;
  END IF;

  INSERT INTO public.calls (
    conversation_id, created_by, call_type, status
  )
  VALUES (
    p_conversation_id, v_user_id, p_call_type, 'ringing'
  )
  RETURNING id INTO v_call_id;

  INSERT INTO public.call_participants (
    call_id, user_id, status, joined_at
  )
  SELECT
    v_call_id,
    cm.user_id,
    CASE WHEN cm.user_id = v_user_id THEN 'accepted' ELSE 'ringing' END,
    CASE WHEN cm.user_id = v_user_id THEN now() ELSE NULL END
  FROM public.conversation_members cm
  WHERE cm.conversation_id = p_conversation_id;

  RETURN v_call_id;
END;
$$;

REVOKE ALL ON FUNCTION public.start_call(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_call(uuid, text) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'calls'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.calls;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'call_participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.call_participants;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'call_signals'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.call_signals;
  END IF;
END;
$$;
