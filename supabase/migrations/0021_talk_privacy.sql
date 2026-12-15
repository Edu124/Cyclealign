-- 0021 — Talk privacy: signed-in readers only, and anonymous really means anonymous.
--
-- Before this, anyone holding the app's public key (no sign-in needed) could
-- read every Talk post, reply and reaction WITH the author's user_id — so all
-- "anonymous" posts by one person could be linked together.
--
-- After this:
--   • The raw tables only return your own rows (admins still see everything,
--     so moderation keeps working).
--   • Everyone else reads through three views that require sign-in and blank
--     out user_id on other people's anonymous posts/replies and on other
--     people's reactions.
--
-- Run AFTER the app update that reads these views is live (the app falls back
-- to the raw tables when the views don't exist yet). Safe to run twice.

-- ── 1. Raw tables: own rows + admins only ────────────────────────────────────
DROP POLICY IF EXISTS "posts_select" ON community_posts;
CREATE POLICY "posts_select" ON community_posts FOR SELECT
  USING (auth.uid() = user_id OR public.is_community_admin());

DROP POLICY IF EXISTS "replies_select" ON post_replies;
CREATE POLICY "replies_select" ON post_replies FOR SELECT
  USING (auth.uid() = user_id OR public.is_community_admin());

DROP POLICY IF EXISTS "reactions_select" ON post_reactions;
CREATE POLICY "reactions_select" ON post_reactions FOR SELECT
  USING (auth.uid() = user_id OR public.is_community_admin());

-- ── 2. Feed views (run as the view owner, rules re-applied in WHERE) ─────────
-- security_barrier stops a caller's filter functions from peeking at rows the
-- WHERE clause would hide. cycle_day is deliberately not exposed.
CREATE OR REPLACE VIEW public.community_posts_feed WITH (security_barrier = true) AS
SELECT
  p.id,
  CASE WHEN p.is_anonymous AND p.user_id IS DISTINCT FROM auth.uid() AND NOT public.is_community_admin()
       THEN NULL ELSE p.user_id END AS user_id,
  p.topic_id,
  p.content,
  p.is_anonymous,
  p.phase_key,
  p.created_at,
  p.status
FROM community_posts p
WHERE auth.uid() IS NOT NULL
  AND (p.status = 'visible' OR p.user_id = auth.uid() OR public.is_community_admin());

CREATE OR REPLACE VIEW public.post_replies_feed WITH (security_barrier = true) AS
SELECT
  r.id,
  r.post_id,
  CASE WHEN r.is_anonymous AND r.user_id IS DISTINCT FROM auth.uid() AND NOT public.is_community_admin()
       THEN NULL ELSE r.user_id END AS user_id,
  r.content,
  r.is_anonymous,
  r.created_at,
  r.status
FROM post_replies r
WHERE auth.uid() IS NOT NULL
  AND (r.status = 'visible' OR r.user_id = auth.uid() OR public.is_community_admin());

-- Reactions: counts for everyone, but only your own reaction keeps its user_id.
CREATE OR REPLACE VIEW public.post_reactions_feed WITH (security_barrier = true) AS
SELECT
  x.id,
  x.post_id,
  x.reaction_type,
  CASE WHEN x.user_id = auth.uid() THEN x.user_id ELSE NULL END AS user_id,
  x.created_at
FROM post_reactions x
WHERE auth.uid() IS NOT NULL;

-- ── 3. Signed-in app users only ──────────────────────────────────────────────
REVOKE ALL ON public.community_posts_feed, public.post_replies_feed, public.post_reactions_feed FROM PUBLIC, anon;
GRANT SELECT ON public.community_posts_feed, public.post_replies_feed, public.post_reactions_feed TO authenticated;
