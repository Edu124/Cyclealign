-- 0022 — Let a member change her poll vote (client feedback, Dec 2026:
-- "unable to vote" — after one tap the poll was locked for good).
-- Run after 0016_talk_v2.sql. Safe to run more than once.
--
-- One SECURITY DEFINER function casts OR changes her own vote, so no UPDATE
-- policy is needed on the table (a direct update could otherwise move a
-- vote to another topic). Still one vote per person per topic; results stay
-- totals-only (topic_poll_results is unchanged).

CREATE OR REPLACE FUNCTION public.cast_poll_vote(p_topic uuid, p_option int)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  n_options int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_array_length(t.poll_options) INTO n_options
  FROM community_topics t
  WHERE t.id = p_topic AND jsonb_typeof(t.poll_options) = 'array';

  IF n_options IS NULL OR p_option < 0 OR p_option >= n_options THEN
    RAISE EXCEPTION 'invalid poll option' USING ERRCODE = '22023';
  END IF;

  INSERT INTO topic_poll_votes (topic_id, user_id, option_index)
  VALUES (p_topic, auth.uid(), p_option)
  ON CONFLICT (topic_id, user_id)
  DO UPDATE SET option_index = EXCLUDED.option_index, created_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.cast_poll_vote(uuid, int) FROM public;
GRANT EXECUTE ON FUNCTION public.cast_poll_vote(uuid, int) TO authenticated;
