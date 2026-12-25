-- Shet Net: secure friendship system

CREATE TABLE public.friendships (
  user_low_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_high_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_low_id, user_high_id),
  CHECK (user_low_id < user_high_id),
  CHECK (requested_by IN (user_low_id, user_high_id))
);

CREATE INDEX friendships_requested_by_idx
  ON public.friendships (requested_by, status);

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;

CREATE POLICY friendships_select_participants
  ON public.friendships
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_low_id
    OR auth.uid() = user_high_id
  );

REVOKE ALL ON TABLE public.friendships FROM anon, authenticated;
GRANT SELECT ON TABLE public.friendships TO authenticated;


-- Send a friendship request
CREATE OR REPLACE FUNCTION public.send_friend_request(
  p_target_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_status text;
  v_requester uuid;
  v_inserted integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_target_user_id IS NULL OR p_target_user_id = v_actor THEN
    RAISE EXCEPTION 'Invalid target user';
  END IF;

  v_low := LEAST(v_actor, p_target_user_id);
  v_high := GREATEST(v_actor, p_target_user_id);

  INSERT INTO public.friendships (
    user_low_id, user_high_id, requested_by, status
  )
  VALUES (v_low, v_high, v_actor, 'pending')
  ON CONFLICT (user_low_id, user_high_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    SELECT status, requested_by
    INTO v_status, v_requester
    FROM public.friendships
    WHERE user_low_id = v_low AND user_high_id = v_high;

    IF v_status = 'accepted' THEN
      RAISE EXCEPTION 'You are already friends';
    ELSIF v_requester = v_actor THEN
      RAISE EXCEPTION 'Friend request already sent';
    ELSE
      RAISE EXCEPTION 'This user has already sent you a request';
    END IF;
  END IF;
END;
$$;


-- Accept an incoming request
CREATE OR REPLACE FUNCTION public.accept_friend_request(
  p_other_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_requester uuid;
  v_status text;
BEGIN
  IF v_actor IS NULL OR p_other_user_id IS NULL
     OR p_other_user_id = v_actor THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  v_low := LEAST(v_actor, p_other_user_id);
  v_high := GREATEST(v_actor, p_other_user_id);

  SELECT status, requested_by
  INTO v_status, v_requester
  FROM public.friendships
  WHERE user_low_id = v_low AND user_high_id = v_high
  FOR UPDATE;

  IF NOT FOUND OR v_status <> 'pending' OR v_requester = v_actor THEN
    RAISE EXCEPTION 'No incoming request to accept';
  END IF;

  UPDATE public.friendships
  SET status = 'accepted', updated_at = now()
  WHERE user_low_id = v_low AND user_high_id = v_high;
END;
$$;

-- Reject an incoming request
CREATE OR REPLACE FUNCTION public.reject_friend_request(
  p_other_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_deleted integer;
BEGIN
  IF v_actor IS NULL OR p_other_user_id IS NULL
     OR p_other_user_id = v_actor THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  v_low := LEAST(v_actor, p_other_user_id);
  v_high := GREATEST(v_actor, p_other_user_id);

  DELETE FROM public.friendships
  WHERE user_low_id = v_low
    AND user_high_id = v_high
    AND status = 'pending'
    AND requested_by <> v_actor;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF v_deleted = 0 THEN
    RAISE EXCEPTION 'No incoming request to reject';
  END IF;
END;
$$;


-- Cancel an outgoing request
CREATE OR REPLACE FUNCTION public.cancel_friend_request(
  p_target_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_deleted integer;
BEGIN
  IF v_actor IS NULL OR p_target_user_id IS NULL
     OR p_target_user_id = v_actor THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  v_low := LEAST(v_actor, p_target_user_id);
  v_high := GREATEST(v_actor, p_target_user_id);

  DELETE FROM public.friendships
  WHERE user_low_id = v_low
    AND user_high_id = v_high
    AND status = 'pending'
    AND requested_by = v_actor;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF v_deleted = 0 THEN
    RAISE EXCEPTION 'No outgoing request to cancel';
  END IF;
END;
$$;


-- Remove an accepted friendship
CREATE OR REPLACE FUNCTION public.remove_friend(
  p_other_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_deleted integer;
BEGIN
  IF v_actor IS NULL OR p_other_user_id IS NULL
     OR p_other_user_id = v_actor THEN
    RAISE EXCEPTION 'Invalid user';
  END IF;

  v_low := LEAST(v_actor, p_other_user_id);
  v_high := GREATEST(v_actor, p_other_user_id);

  DELETE FROM public.friendships
  WHERE user_low_id = v_low
    AND user_high_id = v_high
    AND status = 'accepted';

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF v_deleted = 0 THEN
    RAISE EXCEPTION 'Friendship not found';
  END IF;
END;
$$;


-- Restrict function execution
REVOKE ALL ON FUNCTION public.send_friend_request(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.accept_friend_request(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reject_friend_request(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_friend_request(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.remove_friend(uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.send_friend_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_friend_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_friend_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_friend_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_friend(uuid) TO authenticated;
