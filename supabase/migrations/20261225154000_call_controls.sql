-- Secure call controls

CREATE OR REPLACE FUNCTION public.respond_to_call(
  p_call_id uuid,
  p_accept boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_status text;
  v_is_group boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT c.status, conv.is_group
  INTO v_status, v_is_group
  FROM public.calls c
  JOIN public.conversations conv ON conv.id = c.conversation_id
  WHERE c.id = p_call_id
  FOR UPDATE OF c;

  IF NOT FOUND OR (
    v_status <> 'ringing'
    AND NOT (v_is_group AND v_status = 'active')
  ) THEN
    RAISE EXCEPTION 'Call is not available';
  END IF;

  UPDATE public.call_participants
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
      joined_at = CASE WHEN p_accept THEN now() ELSE NULL END
  WHERE call_id = p_call_id
    AND user_id = v_user_id
    AND status = 'ringing';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No pending invitation for this user';
  END IF;

  IF p_accept THEN
    UPDATE public.calls
    SET status = 'active',
        answered_at = COALESCE(answered_at, now())
    WHERE id = p_call_id
      AND status = 'ringing';
  ELSIF NOT v_is_group THEN
    UPDATE public.calls
    SET status = 'rejected',
        ended_at = now()
    WHERE id = p_call_id;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM public.call_participants cp
      WHERE cp.call_id = p_call_id
        AND cp.status = 'ringing'
    )
    AND (
      SELECT count(*)
      FROM public.call_participants cp
      WHERE cp.call_id = p_call_id
        AND cp.status = 'accepted'
    ) <= 1 THEN
      UPDATE public.calls
      SET status = 'rejected',
          ended_at = now()
      WHERE id = p_call_id;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_call(p_call_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_creator uuid;
  v_is_group boolean;
  v_status text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT c.created_by, conv.is_group, c.status
  INTO v_creator, v_is_group, v_status
  FROM public.calls c
  JOIN public.conversations conv ON conv.id = c.conversation_id
  WHERE c.id = p_call_id
    AND EXISTS (
      SELECT 1
      FROM public.call_participants cp
      WHERE cp.call_id = c.id
        AND cp.user_id = v_user_id
    )
  FOR UPDATE OF c;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Call not found or access denied';
  END IF;

  IF v_status IN ('ended', 'rejected', 'cancelled', 'missed') THEN
    RETURN;
  END IF;

  IF NOT v_is_group OR v_creator = v_user_id THEN
    UPDATE public.calls
    SET status = CASE
          WHEN status = 'ringing' THEN 'cancelled'
          ELSE 'ended'
        END,
        ended_at = now()
    WHERE id = p_call_id;

    UPDATE public.call_participants
    SET status = CASE
          WHEN status = 'ringing' THEN 'missed'
          WHEN status = 'accepted' THEN 'left'
          ELSE status
        END,
        left_at = CASE
          WHEN status IN ('ringing', 'accepted') THEN now()
          ELSE left_at
        END
    WHERE call_id = p_call_id
      AND status IN ('ringing', 'accepted');
  ELSE
    UPDATE public.call_participants
    SET status = 'left',
        left_at = now()
    WHERE call_id = p_call_id
      AND user_id = v_user_id
      AND status = 'accepted';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_call(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.end_call(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.respond_to_call(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.end_call(uuid) TO authenticated;
