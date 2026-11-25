-- Partner accounts (Flo-style "I'm joining as a partner").
--
-- A partner signs up with her invite code and never answers cycle questions.
-- This migration is ADDITIVE except for one security fix (see 4).
-- Run after 0018. Safe to run more than once.
--
-- ROLLBACK (only if needed):
--   DROP FUNCTION IF EXISTS public.check_partner_code(text);
--   DROP FUNCTION IF EXISTS public.claim_partner_code(text, text);
--   DROP FUNCTION IF EXISTS public.partner_leave();
--   ALTER TABLE public.profiles DROP COLUMN IF EXISTS account_type;
--   ALTER TABLE public.partner_links DROP COLUMN IF EXISTS expires_at, DROP COLUMN IF EXISTS partner_name,
--     DROP COLUMN IF EXISTS sharer_name, DROP COLUMN IF EXISTS ended_by, DROP COLUMN IF EXISTS ended_at,
--     DROP COLUMN IF EXISTS shared_energy, DROP COLUMN IF EXISTS shared_mood, DROP COLUMN IF EXISTS shared_outlook;
--   and re-create the two 0010 policies "partner_links_lookup_pending" / "partner_links_claim".

-- 1. Account type: 'main' (tracks her own cycle) or 'partner' (supports someone).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_type text NOT NULL DEFAULT 'main'
    CHECK (account_type IN ('main', 'partner'));

-- 2. Link details.
ALTER TABLE public.partner_links
  -- New codes are valid for 7 days. NULL (codes made before this) = no expiry.
  ADD COLUMN IF NOT EXISTS expires_at     timestamptz,
  -- First names each side chose to show the other.
  ADD COLUMN IF NOT EXISTS partner_name   text CHECK (partner_name IS NULL OR char_length(partner_name) <= 40),
  ADD COLUMN IF NOT EXISTS sharer_name    text CHECK (sharer_name IS NULL OR char_length(sharer_name) <= 40),
  -- Who ended the connection, so the other side sees "sharing was turned off".
  ADD COLUMN IF NOT EXISTS ended_by       text CHECK (ended_by IS NULL OR ended_by IN ('sharer', 'partner')),
  ADD COLUMN IF NOT EXISTS ended_at       timestamptz,
  -- Only written when she turns on "Energy & mood detail" (1–5, and a mood key).
  ADD COLUMN IF NOT EXISTS shared_energy  smallint CHECK (shared_energy IS NULL OR shared_energy BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS shared_mood    text CHECK (shared_mood IS NULL OR char_length(shared_mood) <= 20),
  -- Only written when she shares her cycle phase: the next days as
  -- [{"date":"2026-11-26","kind":"period"|"rising"|"peak"|"winding"}] — an estimate.
  ADD COLUMN IF NOT EXISTS shared_outlook jsonb;

ALTER TABLE public.partner_links ALTER COLUMN expires_at SET DEFAULT now() + interval '7 days';

-- 3. Codes are checked and claimed only through these functions.

-- Callable before sign-up: says whether a code can be used, nothing else
-- (never who it belongs to).
CREATE OR REPLACE FUNCTION public.check_partner_code(p_code text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN l.id IS NULL THEN 'invalid'
    WHEN l.status <> 'pending' OR l.partner_user_id IS NOT NULL THEN 'used'
    WHEN l.expires_at IS NOT NULL AND l.expires_at < now() THEN 'expired'
    ELSE 'ok'
  END
  FROM (SELECT 1) AS one
  LEFT JOIN public.partner_links l ON l.invite_code = upper(trim(p_code));
$$;

-- Connects the signed-in user as the partner. One partner connection per
-- person: an older connection of theirs is ended first.
CREATE OR REPLACE FUNCTION public.claim_partner_code(p_code text, p_name text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_link public.partner_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN json_build_object('ok', false, 'error', 'not_signed_in');
  END IF;

  SELECT * INTO v_link FROM public.partner_links
   WHERE invite_code = upper(trim(p_code))
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'error', 'invalid');
  END IF;
  IF v_link.user_id = v_uid THEN
    RETURN json_build_object('ok', false, 'error', 'own_code');
  END IF;
  IF v_link.status <> 'pending' OR v_link.partner_user_id IS NOT NULL THEN
    RETURN json_build_object('ok', false, 'error', 'used');
  END IF;
  IF v_link.expires_at IS NOT NULL AND v_link.expires_at < now() THEN
    RETURN json_build_object('ok', false, 'error', 'expired');
  END IF;

  UPDATE public.partner_links
     SET status = 'revoked', ended_by = 'partner', ended_at = now(),
         shared_phase = NULL, shared_tough_day = NULL, shared_message = NULL,
         shared_energy = NULL, shared_mood = NULL, shared_outlook = NULL
   WHERE partner_user_id = v_uid AND status = 'active';

  UPDATE public.partner_links
     SET partner_user_id = v_uid,
         status = 'active',
         partner_name = nullif(left(trim(coalesce(p_name, '')), 40), ''),
         updated_at = now()
   WHERE id = v_link.id;

  RETURN json_build_object('ok', true, 'link_id', v_link.id);
END;
$$;

-- The partner ends the connection from their side (or deletes their account).
CREATE OR REPLACE FUNCTION public.partner_leave()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.partner_links
     SET status = 'revoked', ended_by = 'partner', ended_at = now(),
         shared_phase = NULL, shared_tough_day = NULL, shared_message = NULL,
         shared_energy = NULL, shared_mood = NULL, shared_outlook = NULL
   WHERE partner_user_id = auth.uid() AND status = 'active';
$$;

REVOKE ALL ON FUNCTION public.check_partner_code(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_partner_code(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.partner_leave() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_partner_code(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_partner_code(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_leave() TO authenticated;

-- 4. SECURITY FIX: 0010 let any signed-in user list every unclaimed invite
--    (and claim one that wasn't theirs). Lookups and claims now go only through
--    the functions above. App versions from before this release fall back to
--    the old direct lookup and simply get "code not valid" until they update
--    (updates now apply on the next app open).
DROP POLICY IF EXISTS "partner_links_lookup_pending" ON public.partner_links;
DROP POLICY IF EXISTS "partner_links_claim" ON public.partner_links;
