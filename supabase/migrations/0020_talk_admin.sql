-- Circle -> Talk admin tools (follow-up to 0016_talk_v2.sql). Safe to re-run.
--
-- 1. talk_topic_stats gains topic_id, so the app can show each topic's numbers
--    (views, participation, votes, posts, replies, reactions, reports).
-- 2. Talk settings the team can change in the app, without a release:
--      {"phasePersonalization": true, "rotationDays": 75}
--    phasePersonalization false = everyone gets all-phases topics (pause)
--    rotationDays (60-90)       = how long before a question can return.
--
-- ROLLBACK: DELETE FROM public.app_content WHERE key = 'talk_settings';
--           DROP POLICY IF EXISTS "app_content talk settings admin write" ON public.app_content;
--           (the extra view column is harmless)

CREATE OR REPLACE VIEW public.talk_topic_stats
WITH (security_invoker = true) AS
SELECT t.topic_code, t.title, t.category, t.status,
  count(DISTINCT e.user_id) FILTER (WHERE e.event = 'topic_view') AS viewers,
  count(DISTINCT e.user_id) FILTER (WHERE e.event IN ('poll_vote','post','reply')) AS participants,
  count(*) FILTER (WHERE e.event = 'poll_vote') AS poll_votes,
  count(*) FILTER (WHERE e.event = 'post') AS posts,
  count(*) FILTER (WHERE e.event = 'reply') AS replies,
  count(*) FILTER (WHERE e.event = 'reaction') AS reactions,
  count(*) FILTER (WHERE e.event = 'report') AS reports,
  t.id AS topic_id
FROM community_topics t
LEFT JOIN talk_events e ON e.topic_id = t.id
GROUP BY t.id;

INSERT INTO public.app_content (key, data)
VALUES ('talk_settings', '{"phasePersonalization": true, "rotationDays": 75}'::jsonb)
ON CONFLICT (key) DO NOTHING;

DROP POLICY IF EXISTS "app_content talk settings admin write" ON public.app_content;
CREATE POLICY "app_content talk settings admin write"
  ON public.app_content FOR UPDATE TO authenticated
  USING (key = 'talk_settings' AND public.is_community_admin())
  WITH CHECK (key = 'talk_settings' AND public.is_community_admin());
