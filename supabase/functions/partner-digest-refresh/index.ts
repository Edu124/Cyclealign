// Keeps every connected partner's "Support someone" message fresh even when
// the sharer hasn't opened the app. The app only republishes its digest while
// it's running, so without this a friend would keep seeing the last message
// for as long as she stays away. This job recomputes it from the cycle data
// already synced to Supabase and writes it onto the same partner_links row.
//
// Called on a schedule by pg_cron (see migration 0011) — NOT by the app.
// Deploy:  supabase functions deploy partner-digest-refresh --no-verify-jwt
// Auth:    the x-cron-secret header must match the vault secret
//          `partner_digest_cron_secret` (see migration 0011).
//
// Safe to call repeatedly. A link is refreshed when it hasn't been updated
// for STALE_AFTER_HOURS, or when what's shown was published on an earlier day
// and no longer matches today (her phase moved on while the app sat closed or
// in the background). Anything published today is left alone, so a change she
// just made on her phone is never overwritten (see shouldRefreshLink).
// Add ?dryRun=1 to see what would change without writing anything.

import { createClient } from 'jsr:@supabase/supabase-js@2';
import {
  CAPACITY_TO_PHASE_KEY,
  adaptiveTone,
  capacityPhaseForDate,
  firstName,
  isToughDay,
  outlookAllowed,
  partnerOutlook,
  pickAdaptiveMessage,
  pickPartnerMessage,
  resolveModeFromAnswers,
  shouldRefreshLink,
} from '../_shared/partnerDigest.ts';

// Columns added in migration 0019; dropped from the write if not there yet.
const NEW_COLUMNS = ['sharer_name', 'shared_energy', 'shared_mood', 'shared_outlook'];

const STALE_AFTER_HOURS = 20;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  // The shared secret lives in the database vault (the same one the pg_cron
  // job sends), so there is nothing to keep in sync in two places.
  const { data: expected } = await supabase.rpc('get_partner_cron_secret');
  const given = req.headers.get('x-cron-secret') ?? '';
  if (!expected || typeof expected !== 'string' || !timingSafeEqual(given, expected)) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const url = new URL(req.url);
  const dryRun = url.searchParams.get('dryRun') === '1';
  const force = url.searchParams.get('force') === '1';

  const todayISO = new Date().toISOString().slice(0, 10);
  const now = Date.now();

  const { data: links, error } = await supabase
    .from('partner_links')
    .select('*')
    .eq('status', 'active');
  if (error) return json({ error: error.message }, 500);

  const result = { active: links?.length ?? 0, due: 0, updated: 0, skipped: 0, failed: 0 };
  const preview: unknown[] = [];

  for (const link of links ?? []) {
    try {
      const [{ data: profile }, { data: cycles }, { data: todaysLog }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', link.user_id).maybeSingle(),
        supabase.from('cycle_logs').select('start_date').eq('user_id', link.user_id).order('start_date', { ascending: false }),
        supabase.from('daily_logs').select('energy, mood, sleep_quality').eq('user_id', link.user_id).eq('date_iso', todayISO).maybeSingle(),
      ]);

      const mode = resolveModeFromAnswers(profile?.cycle_regularity, profile?.health_context);
      const starts = (cycles ?? []).map((c: { start_date: string }) => c.start_date);

      let patch: {
        shared_phase: string | null;
        shared_tough_day: boolean | null;
        shared_message: string | null;
        shared_updated_at: string;
        [extra: string]: unknown;
      };
      // Only what she switched on: her first name, and today's energy/mood when "Energy & mood detail" is on.
      const energyMood = link.share_energy_mood && todaysLog
        ? { shared_energy: todaysLog.energy ?? null, shared_mood: todaysLog.mood ?? null }
        : { shared_energy: null, shared_mood: null };
      const extras = { sharer_name: firstName(profile?.name), ...energyMood };
      let phaseForPreview: string | null = null;
      let toughForPreview = false;

      if (mode !== 'regular') {
        // Irregular / perimenopause: never a cycle phase — only how she says she is today.
        if (!profile) {
          result.skipped++;
          continue;
        }
        const tone = adaptiveTone(
          todaysLog ? { energy: todaysLog.energy, mood: todaysLog.mood, sleepQuality: todaysLog.sleep_quality } : null,
        );
        toughForPreview = tone === 'tough';
        patch = {
          shared_phase: null,
          shared_tough_day: link.share_tough_day ? toughForPreview : null,
          shared_message: link.share_tough_day ? pickAdaptiveMessage(tone, todayISO) : null,
          shared_updated_at: new Date().toISOString(),
          ...extras,
          shared_outlook: null,
        };
      } else {
        if (!profile || starts.length === 0) {
          result.skipped++;
          continue;
        }
        const phase = capacityPhaseForDate({
          lastPeriodStart: starts[0],
          avgCycleLength: profile.avg_cycle_length,
          avgPeriodLength: profile.avg_period_length,
          periodStarts: starts,
          todayISO,
          cycleLengthPreference: profile.cycle_length_preference,
        });
        const toughDay = isToughDay(phase, todaysLog);
        phaseForPreview = phase;
        toughForPreview = toughDay;
        patch = {
          shared_phase: link.share_phase ? CAPACITY_TO_PHASE_KEY[phase] : null,
          shared_tough_day: link.share_tough_day ? toughDay : null,
          shared_message: link.share_tough_day ? pickPartnerMessage(phase, toughDay, todayISO) : null,
          shared_updated_at: new Date().toISOString(),
          ...extras,
          shared_outlook:
            link.share_phase &&
            outlookAllowed({
              cycleRegularity: profile.cycle_regularity,
              healthContext: profile.health_context,
              cycleLengthPreference: profile.cycle_length_preference,
              periodStarts: starts,
            })
              ? partnerOutlook({
                  lastPeriodStart: starts[0],
                  avgCycleLength: profile.avg_cycle_length,
                  avgPeriodLength: profile.avg_period_length,
                  periodStarts: starts,
                  todayISO,
                  cycleLengthPreference: profile.cycle_length_preference,
                })
              : null,
        };
      }

      const due = force || shouldRefreshLink({
        sharedUpdatedAt: link.shared_updated_at,
        current: { shared_phase: link.shared_phase, shared_tough_day: link.shared_tough_day, shared_message: link.shared_message },
        next: patch,
        todayISO,
        now,
        staleAfterHours: STALE_AFTER_HOURS,
      });
      if (!due) continue;
      result.due++;

      if (dryRun) {
        preview.push({ link: link.id, mode, phase: phaseForPreview, toughDay: toughForPreview, message: patch.shared_message });
        continue;
      }

      let { error: upErr } = await supabase.from('partner_links').update(patch).eq('id', link.id);
      if (upErr && /column|schema cache/i.test(upErr.message ?? '')) {
        // Migration 0019 not run yet: write only the original columns.
        const legacy = Object.fromEntries(Object.entries(patch).filter(([k]) => !NEW_COLUMNS.includes(k)));
        ({ error: upErr } = await supabase.from('partner_links').update(legacy).eq('id', link.id));
      }
      if (upErr) throw upErr;
      result.updated++;
    } catch (e) {
      console.error('partner-digest-refresh failed for link', link.id, e);
      result.failed++;
    }
  }

  return json(dryRun ? { ...result, dryRun: true, preview } : result);
});
