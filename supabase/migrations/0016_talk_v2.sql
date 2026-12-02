-- Circle -> Talk v2 (CycleAlign_Circle_Talk_Developer_Artifact).
-- Run after 0015_app_content_nutrition.sql.
--
-- Adds: the topic content model + 36-topic starter library, polls (one vote
-- per account, results only after voting), replies, moderation (hide/remove
-- with an audit log), reply reports and privacy-safe analytics events.
-- Old app versions keep working: they still read the single is_active topic.
--
-- Admins manage topics without a release: Supabase Table Editor ->
-- community_topics (status, starts_at / ends_at, is_pinned), or in the app
-- (admin "Topics" sheet).

-- ── 0. Security: nobody can make themselves an admin from the app ─────────────
-- profiles_update lets users edit their own row; without this guard a user
-- could set is_admin = true on themselves. Only the dashboard / service role
-- may change it now.
CREATE OR REPLACE FUNCTION public.profiles_protect_is_admin()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF coalesce(auth.role(), '') IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_admin := false;
    ELSE
      NEW.is_admin := OLD.is_admin;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_is_admin ON public.profiles;
CREATE TRIGGER profiles_protect_is_admin
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_protect_is_admin();

CREATE OR REPLACE FUNCTION public.is_community_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT coalesce((SELECT is_admin FROM profiles WHERE id = auth.uid()), false) $$;

-- ── 1. Topic content model ────────────────────────────────────────────────────
ALTER TABLE community_topics
  ADD COLUMN IF NOT EXISTS topic_code        text UNIQUE,
  ADD COLUMN IF NOT EXISTS category          text,
  ADD COLUMN IF NOT EXISTS phase_tags        text[] NOT NULL DEFAULT ARRAY['all']::text[],
  ADD COLUMN IF NOT EXISTS format            text   NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS poll_options      jsonb,
  ADD COLUMN IF NOT EXISTS status            text   NOT NULL DEFAULT 'live',
  ADD COLUMN IF NOT EXISTS starts_at         timestamptz,
  ADD COLUMN IF NOT EXISTS ends_at           timestamptz,
  ADD COLUMN IF NOT EXISTS timezone          text   NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN IF NOT EXISTS is_pinned         boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS comments_enabled  boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_anonymous   boolean NOT NULL DEFAULT true;

DO $$ BEGIN
  ALTER TABLE community_topics ADD CONSTRAINT community_topics_status_check
    CHECK (status IN ('draft','in_review','scheduled','live','paused','archived'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE community_topics ADD CONSTRAINT community_topics_format_check
    CHECK (format IN ('text','poll','poll_text','text_poll'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE community_topics ADD CONSTRAINT community_topics_phase_tags_check
    CHECK (phase_tags <@ ARRAY['menstrual','follicular','ovulation','luteal','all']::text[] AND cardinality(phase_tags) > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Topics posted before v2 stay readable in the feed, but are no longer featured
-- (the new library and the selection rules take over).
UPDATE community_topics SET status = 'archived' WHERE topic_code IS NULL AND status = 'live';

-- Starter library. Re-running never duplicates or overwrites edited topics.
INSERT INTO community_topics (topic_code, title, body, category, phase_tags, format, poll_options, status, is_active)
SELECT v.code, v.question, v.line, v.cat, v.tags, v.fmt, v.poll, 'live', false
FROM (VALUES
  ('T01', 'What makes a difficult period day a little easier for you?', 'Share one thing that helps: rest, warmth, food, support, or something else.', 'Comfort & care', ARRAY['menstrual']::text[], 'text_poll', '["Rest", "Warmth", "Food", "Support from someone", "Something else"]'::jsonb),
  ('T02', 'Have you ever pushed through your period because you felt you could not slow down?', 'What made you feel you had to keep going?', 'Expectations', ARRAY['menstrual']::text[], 'text', NULL),
  ('T03', 'What do you wish people understood about period days?', 'A small change in understanding can make a difference.', 'Asking for support', ARRAY['menstrual']::text[], 'text', NULL),
  ('T04', 'Do you ever feel guilty when you cancel plans because you are not feeling your best?', 'What helps you give yourself permission to rest?', 'Guilt & rest', ARRAY['menstrual']::text[], 'poll_text', '["Often", "Sometimes", "Rarely", "Prefer not to say"]'::jsonb),
  ('T05', 'What is your go-to comfort food on a difficult day?', 'Share a snack, meal or family favourite.', 'Comfort food', ARRAY['menstrual']::text[], 'text_poll', '["Something sweet", "Something savoury", "A warm home meal", "Something else"]'::jsonb),
  ('T06', 'Have you ever hidden period discomfort at work or school?', 'What would make it easier to ask for what you need?', 'Workplace', ARRAY['menstrual']::text[], 'text', NULL),
  ('T07', 'What is one habit you keep trying to restart?', 'No perfect routines required—small steps count.', 'Fresh starts', ARRAY['follicular']::text[], 'text', NULL),
  ('T08', 'Do you plan your week around how you feel, or follow the same routine every day?', 'What works best for your real life?', 'Planning', ARRAY['follicular']::text[], 'poll_text', '["Around how I feel", "Same routine daily", "A bit of both", "Something else"]'::jsonb),
  ('T09', 'What is one small win you are proud of this week?', 'It can be work, home, health or something just for you.', 'Small wins', ARRAY['follicular']::text[], 'text', NULL),
  ('T10', 'Ever had a day when you suddenly wanted to organise your whole life?', 'What did you start with—and did it last?', 'Motivation', ARRAY['follicular']::text[], 'text', NULL),
  ('T11', 'What is one thing you want to make more time for this month?', 'Choose something realistic for you.', 'Boundaries', ARRAY['follicular']::text[], 'text', NULL),
  ('T12', 'What kind of movement do you actually enjoy—not just feel you should do?', 'Walking, dancing, yoga, sport, stretching or rest all count as personal choices.', 'Movement', ARRAY['follicular']::text[], 'text_poll', '["Walking", "Dancing", "Yoga or stretching", "Sport", "Something else"]'::jsonb),
  ('T13', 'When do you feel most comfortable being yourself?', 'Tell us what helps you feel that way.', 'Confidence', ARRAY['ovulation']::text[], 'text', NULL),
  ('T14', 'Do you ever feel pressure to be the confident, outgoing version of yourself?', 'What do you do when you need a quieter day?', 'Social pressure', ARRAY['ovulation']::text[], 'text', NULL),
  ('T15', 'Have you ever said yes to plans when you really wanted to say no?', 'What makes it easier to be honest about your needs?', 'Boundaries', ARRAY['ovulation']::text[], 'poll_text', '["Often", "Sometimes", "Rarely", "Prefer not to say"]'::jsonb),
  ('T16', 'What is one thing that helps you feel confident on a difficult day?', 'It could be a person, outfit, routine, song or mindset.', 'Self-expression', ARRAY['ovulation']::text[], 'text', NULL),
  ('T17', 'What makes you feel genuinely supported by another woman?', 'Share a small action or a sentence you remember.', 'Connection', ARRAY['ovulation']::text[], 'text', NULL),
  ('T18', 'Is it easy for you to tell people what support you need?', 'What makes that conversation easier or harder?', 'Communication', ARRAY['ovulation']::text[], 'poll_text', '["Usually easy", "Depends on the person", "Usually hard", "Prefer not to say"]'::jsonb),
  ('T19', 'Do you ever feel like everyone needs something from you at the same time?', 'What helps you make space for yourself?', 'Mental load', ARRAY['luteal']::text[], 'text', NULL),
  ('T20', 'What is one thing you could prepare today to make tomorrow easier?', 'A meal, a plan, clothes, or saying no to one extra task.', 'Preparation', ARRAY['luteal']::text[], 'text', NULL),
  ('T21', 'When you want a satisfying snack, what do you usually reach for?', 'Share your favourite—no food judgement here.', 'Cravings', ARRAY['luteal']::text[], 'text_poll', '["Something sweet", "Something salty", "Something crunchy", "Something else"]'::jsonb),
  ('T22', 'What helps you reset when you feel overwhelmed or less patient than usual?', 'A pause, a walk, music, talking to someone or something else?', 'Patience', ARRAY['luteal']::text[], 'text', NULL),
  ('T23', 'What is one small change that helps you wind down at the end of a long day?', 'Share something realistic, not a perfect routine.', 'Rest & routine', ARRAY['luteal']::text[], 'text', NULL),
  ('T24', 'What is one task you wish someone else would notice without being asked?', 'Let’s talk about the mental load we carry.', 'Invisible work', ARRAY['luteal']::text[], 'text', NULL),
  ('T25', 'Have you ever felt you had to prove you were productive even on a difficult day?', 'What would a more realistic workday look like?', 'Work & productivity', ARRAY['all']::text[], 'text', NULL),
  ('T26', 'Do you find it easy to tell people what kind of support you need?', 'What makes you feel heard rather than judged?', 'Relationships', ARRAY['all']::text[], 'poll_text', '["Yes, mostly", "Depends on the person", "Not really", "Prefer not to say"]'::jsonb),
  ('T27', 'What is something you have learned to appreciate about your body?', 'Share only what feels comfortable.', 'Body image', ARRAY['all']::text[], 'text', NULL),
  ('T28', 'What is the first thing you notice after a poor night’s sleep?', 'Focus, patience, appetite, energy—or something else?', 'Sleep & energy', ARRAY['all']::text[], 'poll_text', '["Focus", "Patience", "Appetite", "Energy", "Something else"]'::jsonb),
  ('T29', 'What is one small thing you do just for yourself?', 'It does not need to cost money or take a lot of time.', 'Self-care', ARRAY['all']::text[], 'text', NULL),
  ('T30', 'What is something about your cycle you wish you had learned earlier?', 'Help another woman feel less alone or confused.', 'Health education', ARRAY['all']::text[], 'text', NULL),
  ('T31', 'What is one piece of advice another woman gave you that stayed with you?', 'Keep it kind and useful for the community.', 'Community support', ARRAY['all']::text[], 'text', NULL),
  ('T32', 'What is your comfort show, song or snack after a long day?', 'Recommend something to the Circle.', 'Lighthearted', ARRAY['all']::text[], 'poll_text', '["A show", "A song", "A snack", "Something else"]'::jsonb),
  ('T33', 'Do you prefer making plans in advance or deciding how you feel on the day?', 'Tell us what works for you.', 'Social life', ARRAY['all']::text[], 'poll_text', '["Plan in advance", "Decide on the day", "Depends on the week", "Something else"]'::jsonb),
  ('T34', 'What is something you no longer feel the need to apologise for?', 'Small boundaries can be big changes.', 'Personal growth', ARRAY['all']::text[], 'text', NULL),
  ('T35', 'What is your easiest meal on a busy day?', 'Share a simple idea someone else can try.', 'Food & routine', ARRAY['all']::text[], 'text', NULL),
  ('T36', 'What makes you feel safe enough to be honest with a friend?', 'A quality, action or phrase that matters to you.', 'Friendship', ARRAY['all']::text[], 'text', NULL)
) AS v(code, question, line, cat, tags, fmt, poll)
ON CONFLICT (topic_code) DO NOTHING;

-- Old app versions read the newest is_active topic: give them a universal one.
UPDATE community_topics SET is_active = false WHERE is_active AND topic_code IS DISTINCT FROM 'T29';
UPDATE community_topics SET is_active = true  WHERE topic_code = 'T29';

-- ── 2. Polls: one vote per account per topic; results only after voting ──────
CREATE TABLE IF NOT EXISTS topic_poll_votes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id     uuid NOT NULL REFERENCES community_topics(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  option_index int  NOT NULL CHECK (option_index BETWEEN 0 AND 4),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_id, user_id)
);
ALTER TABLE topic_poll_votes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "poll_votes_select_own" ON topic_poll_votes;
CREATE POLICY "poll_votes_select_own" ON topic_poll_votes FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "poll_votes_insert_own" ON topic_poll_votes;
CREATE POLICY "poll_votes_insert_own" ON topic_poll_votes FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Aggregate counts only, and only to someone who has voted. Nobody can see
-- how an individual voted.
CREATE OR REPLACE FUNCTION public.topic_poll_results(p_topic uuid)
RETURNS TABLE (option_index int, votes bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT v.option_index, count(*)::bigint
  FROM topic_poll_votes v
  WHERE v.topic_id = p_topic
    AND EXISTS (SELECT 1 FROM topic_poll_votes me WHERE me.topic_id = p_topic AND me.user_id = auth.uid())
  GROUP BY v.option_index
$$;
REVOKE ALL ON FUNCTION public.topic_poll_results(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.topic_poll_results(uuid) TO authenticated;

-- ── 3. Moderation on posts ────────────────────────────────────────────────────
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'visible';
DO $$ BEGIN
  ALTER TABLE community_posts ADD CONSTRAINT community_posts_status_check CHECK (status IN ('visible','hidden','removed'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Hidden / removed posts disappear for everyone except their author and admins.
DROP POLICY IF EXISTS "posts_select" ON community_posts;
CREATE POLICY "posts_select" ON community_posts FOR SELECT
  USING (status = 'visible' OR auth.uid() = user_id OR public.is_community_admin());

-- ── 4. Replies ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS post_replies (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id      uuid NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content      text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 500),
  is_anonymous boolean NOT NULL DEFAULT false,
  status       text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden','removed')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS post_replies_post_idx ON post_replies (post_id, created_at);
ALTER TABLE post_replies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "replies_select" ON post_replies;
CREATE POLICY "replies_select" ON post_replies FOR SELECT
  USING (status = 'visible' OR auth.uid() = user_id OR public.is_community_admin());
DROP POLICY IF EXISTS "replies_insert_own" ON post_replies;
CREATE POLICY "replies_insert_own" ON post_replies FOR INSERT WITH CHECK (auth.uid() = user_id AND status = 'visible');
DROP POLICY IF EXISTS "replies_delete_own" ON post_replies;
CREATE POLICY "replies_delete_own" ON post_replies FOR DELETE USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS reply_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reply_id    uuid NOT NULL REFERENCES post_replies(id) ON DELETE CASCADE,
  reporter_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason      text NOT NULL DEFAULT 'inappropriate',
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reply_id, reporter_id)
);
ALTER TABLE reply_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "reply_reports_insert" ON reply_reports;
CREATE POLICY "reply_reports_insert" ON reply_reports FOR INSERT WITH CHECK (auth.uid() = reporter_id);
DROP POLICY IF EXISTS "reply_reports_admin_select" ON reply_reports;
CREATE POLICY "reply_reports_admin_select" ON reply_reports FOR SELECT USING (public.is_community_admin());

-- ── 5. Moderator actions, always through this function so they are logged ──
CREATE TABLE IF NOT EXISTS moderation_actions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  target_type text NOT NULL CHECK (target_type IN ('post','reply','topic')),
  target_id   uuid NOT NULL,
  action      text NOT NULL,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE moderation_actions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "moderation_actions_admin_select" ON moderation_actions;
CREATE POLICY "moderation_actions_admin_select" ON moderation_actions FOR SELECT USING (public.is_community_admin());

CREATE OR REPLACE FUNCTION public.moderate_content(p_type text, p_id uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_community_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF p_type = 'post' THEN
    IF p_status NOT IN ('visible','hidden','removed') THEN RAISE EXCEPTION 'bad status'; END IF;
    UPDATE community_posts SET status = p_status WHERE id = p_id;
  ELSIF p_type = 'reply' THEN
    IF p_status NOT IN ('visible','hidden','removed') THEN RAISE EXCEPTION 'bad status'; END IF;
    UPDATE post_replies SET status = p_status WHERE id = p_id;
  ELSIF p_type = 'topic' THEN
    IF p_status NOT IN ('draft','in_review','scheduled','live','paused','archived','pin','unpin') THEN RAISE EXCEPTION 'bad status'; END IF;
    IF p_status = 'pin' THEN
      UPDATE community_topics SET is_pinned = false WHERE is_pinned;
      UPDATE community_topics SET is_pinned = true, status = 'live' WHERE id = p_id;
    ELSIF p_status = 'unpin' THEN
      UPDATE community_topics SET is_pinned = false WHERE id = p_id;
    ELSE
      UPDATE community_topics SET status = p_status WHERE id = p_id;
    END IF;
  ELSE
    RAISE EXCEPTION 'bad type';
  END IF;
  INSERT INTO moderation_actions (admin_id, target_type, target_id, action, note)
  VALUES (auth.uid(), p_type, p_id, p_status, p_note);
END;
$$;
REVOKE ALL ON FUNCTION public.moderate_content(text, uuid, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.moderate_content(text, uuid, text, text) TO authenticated;

-- ── 6. Analytics: engagement events only, never health data ──────────────────
CREATE TABLE IF NOT EXISTS talk_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  event      text NOT NULL CHECK (event IN ('topic_view','poll_vote','post','reply','reaction','report')),
  topic_id   uuid REFERENCES community_topics(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS talk_events_topic_idx ON talk_events (topic_id, event);
ALTER TABLE talk_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "talk_events_insert_own" ON talk_events;
CREATE POLICY "talk_events_insert_own" ON talk_events FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "talk_events_admin_select" ON talk_events;
CREATE POLICY "talk_events_admin_select" ON talk_events FOR SELECT USING (public.is_community_admin());

-- Per-topic numbers for the team (unique users per event, plus reports).
CREATE OR REPLACE VIEW public.talk_topic_stats
WITH (security_invoker = true) AS
SELECT t.topic_code, t.title, t.category, t.status,
  count(DISTINCT e.user_id) FILTER (WHERE e.event = 'topic_view') AS viewers,
  count(DISTINCT e.user_id) FILTER (WHERE e.event IN ('poll_vote','post','reply')) AS participants,
  count(*) FILTER (WHERE e.event = 'poll_vote') AS poll_votes,
  count(*) FILTER (WHERE e.event = 'post') AS posts,
  count(*) FILTER (WHERE e.event = 'reply') AS replies,
  count(*) FILTER (WHERE e.event = 'reaction') AS reactions,
  count(*) FILTER (WHERE e.event = 'report') AS reports
FROM community_topics t
LEFT JOIN talk_events e ON e.topic_id = t.id
GROUP BY t.id;
