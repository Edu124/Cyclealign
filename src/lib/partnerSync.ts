import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { capacityPhaseFor } from '@/lib/intelligence/capacity';
import {
  adaptiveTone,
  firstName,
  isToughDay,
  parseOutlook,
  partnerOutlook,
  pickAdaptiveMessage,
  pickPartnerMessage,
  type OutlookDay,
} from '../../supabase/functions/_shared/partnerDigest';
import { isMissingColumn } from '@/lib/sync';
import { todayISO } from '@/lib/dates';
import type { DailyLog } from '@/types/models';
import type { Prediction } from '@/types/models';

export interface PartnerLink {
  id: string;
  userId: string;
  partnerUserId: string | null;
  inviteCode: string;
  status: 'pending' | 'active' | 'revoked';
  sharePhase: boolean;
  shareToughDay: boolean;
  shareEnergyMood: boolean;
  sharedPhase: string | null;
  sharedToughDay: boolean | null;
  sharedMessage: string | null;
  sharedUpdatedAt: string | null;
  /** Added in migration 0019 — undefined/null before it has run. */
  expiresAt?: string | null;
  partnerName?: string | null;
  sharerName?: string | null;
  endedBy?: 'sharer' | 'partner' | null;
  endedAt?: string | null;
  sharedEnergy?: number | null;
  sharedMood?: string | null;
  sharedOutlook?: OutlookDay[];
}

function mapRow(d: any): PartnerLink {
  return {
    id: d.id,
    userId: d.user_id,
    partnerUserId: d.partner_user_id,
    inviteCode: d.invite_code,
    status: d.status,
    sharePhase: d.share_phase,
    shareToughDay: d.share_tough_day,
    shareEnergyMood: d.share_energy_mood,
    sharedPhase: d.shared_phase,
    sharedToughDay: d.shared_tough_day,
    sharedMessage: d.shared_message,
    sharedUpdatedAt: d.shared_updated_at,
    expiresAt: d.expires_at ?? null,
    partnerName: d.partner_name ?? null,
    sharerName: d.sharer_name ?? null,
    endedBy: d.ended_by ?? null,
    endedAt: d.ended_at ?? null,
    sharedEnergy: d.shared_energy ?? null,
    sharedMood: d.shared_mood ?? null,
    sharedOutlook: parseOutlook(d.shared_outlook),
  };
}

/** A pending code past its expiry (codes made before 0019 never expire). */
export function isExpired(link: Pick<PartnerLink, 'status' | 'expiresAt'>, now = Date.now()): boolean {
  return link.status === 'pending' && !!link.expiresAt && new Date(link.expiresAt).getTime() < now;
}

/** PostgREST: the RPC doesn't exist yet (migration 0019 not run). */
function isMissingFunction(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === 'PGRST202' || error.code === '42883' || /function .* does not exist|Could not find the function/i.test(error.message ?? ''));
}

/** Update a link; if the 0019 columns don't exist yet, retry with only the original ones. */
async function updateLink(id: string, patch: Record<string, unknown>, newColumns: string[]): Promise<void> {
  const { error } = await supabase.from('partner_links').update(patch).eq('id', id);
  if (error && isMissingColumn(error)) {
    const legacy = Object.fromEntries(Object.entries(patch).filter(([k]) => !newColumns.includes(k)));
    if (Object.keys(legacy).length) await supabase.from('partner_links').update(legacy).eq('id', id);
  }
}

async function myFirstName(): Promise<string | null> {
  try {
    const { useAppStore } = await import('@/lib/stores/useAppStore');
    return firstName(useAppStore.getState().profile?.name);
  } catch {
    return null;
  }
}

export const PHASE_LABEL: Record<string, string> = {
  menstrual: 'her period',
  follicular: 'her follicular phase',
  ovulation: 'ovulation',
  luteal: 'her luteal phase',
};

/**
 * Digested, opt-in summary — never raw numbers. The wording lives in the
 * shared digest module so the server-side refresh job produces exactly the
 * same messages when she hasn't opened the app.
 */
export function computeDigestedStatus(
  prediction: Prediction,
  todaysLog: DailyLog | undefined,
  now: Date = new Date(),
): { phase: string; toughDay: boolean; message: string } {
  const capPhase = capacityPhaseFor(prediction);
  const toughDay = isToughDay(capPhase, todaysLog);
  const message = pickPartnerMessage(capPhase, toughDay, todayISO(now));

  return { phase: prediction.currentPhase, toughDay, message };
}

function genInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I ambiguity
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

/** The signed-in user's own link, as the sharer — read-only, never creates one. */
export async function getMyInviteIfExists(): Promise<PartnerLink | null> {
  if (!isSupabaseConfigured) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from('partner_links')
    .select('*')
    .eq('user_id', user.id)
    .in('status', ['pending', 'active'])
    .maybeSingle();
  return data ? mapRow(data) : null;
}

/** The signed-in user's own link, as the sharer — creating one if none exists yet. */
export async function getOrCreateMyInvite(): Promise<{ link: PartnerLink | null; error?: string }> {
  if (!isSupabaseConfigured) return { link: null, error: 'Not available in demo mode.' };
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { link: null, error: 'Please sign in first.' };

  const existing = await getMyInviteIfExists();
  if (existing && !isExpired(existing)) return { link: existing };
  // An unused code past its 7 days is replaced with a fresh one.
  if (existing) await supabase.from('partner_links').delete().eq('id', existing.id);

  const name = await myFirstName();
  let { data: created, error } = await supabase
    .from('partner_links')
    .insert({ user_id: user.id, invite_code: genInviteCode(), sharer_name: name })
    .select('*')
    .single();
  if (error && isMissingColumn(error)) {
    ({ data: created, error } = await supabase
      .from('partner_links')
      .insert({ user_id: user.id, invite_code: genInviteCode() })
      .select('*')
      .single());
  }
  if (error || !created) return { link: null, error: error?.message ?? 'Could not create an invite.' };
  return { link: mapRow(created) };
}

export type CodeCheck = 'ok' | 'invalid' | 'used' | 'expired' | 'unknown';

export const CODE_ERROR: Record<Exclude<CodeCheck, 'ok' | 'unknown'> | 'own_code' | 'not_signed_in', string> = {
  invalid: "That code doesn't match an invite. Check the 6 characters and try again.",
  used: 'That code has already been used. Ask her for a new one.',
  expired: 'That code has expired (codes last 7 days). Ask her for a new one.',
  own_code: "You can't connect to your own invite.",
  not_signed_in: 'Please sign in first.',
};

/**
 * Before sign-up: can this code be used? Reveals nothing about whose it is.
 * 'unknown' = the check isn't available yet (migration 0019 not run) — let
 * the partner continue; the claim after sign-up still validates it.
 */
export async function checkPartnerCode(code: string): Promise<CodeCheck> {
  if (!isSupabaseConfigured) return 'unknown';
  const { data, error } = await supabase.rpc('check_partner_code', { p_code: code.trim().toUpperCase() });
  if (error) return 'unknown';
  return (['ok', 'invalid', 'used', 'expired'] as const).includes(data) ? (data as CodeCheck) : 'unknown';
}

/** Connects the signed-in user as her partner. */
export async function acceptInvite(code: string, partnerName?: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { ok: false, error: 'Not available in demo mode.' };
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: CODE_ERROR.not_signed_in };
  const clean = code.trim().toUpperCase();

  const { data, error } = await supabase.rpc('claim_partner_code', {
    p_code: clean,
    p_name: firstName(partnerName) ?? '',
  });
  if (!error) {
    const res = data as { ok: boolean; error?: keyof typeof CODE_ERROR } | null;
    if (res?.ok) return { ok: true };
    return { ok: false, error: CODE_ERROR[res?.error ?? 'invalid'] ?? CODE_ERROR.invalid };
  }
  if (!isMissingFunction(error)) return { ok: false, error: error.message };

  // Before migration 0019: the original direct claim.
  const { data: pending } = await supabase
    .from('partner_links')
    .select('id, user_id')
    .eq('invite_code', clean)
    .eq('status', 'pending')
    .maybeSingle();
  if (!pending) return { ok: false, error: 'That code is invalid or already used.' };
  if (pending.user_id === user.id) return { ok: false, error: CODE_ERROR.own_code };
  const { error: upErr } = await supabase
    .from('partner_links')
    .update({ partner_user_id: user.id, status: 'active' })
    .eq('id', pending.id);
  if (upErr) return { ok: false, error: upErr.message };
  return { ok: true };
}

export async function updateSharingSettings(
  linkId: string,
  settings: Partial<Pick<PartnerLink, 'sharePhase' | 'shareToughDay' | 'shareEnergyMood'>>,
): Promise<void> {
  if (!isSupabaseConfigured) return;
  const patch: Record<string, boolean> = {};
  if (settings.sharePhase !== undefined) patch.share_phase = settings.sharePhase;
  if (settings.shareToughDay !== undefined) patch.share_tough_day = settings.shareToughDay;
  if (settings.shareEnergyMood !== undefined) patch.share_energy_mood = settings.shareEnergyMood;
  await supabase.from('partner_links').update(patch).eq('id', linkId);
}

const NEW_COLUMNS = ['sharer_name', 'shared_energy', 'shared_mood', 'shared_outlook', 'ended_by', 'ended_at'];

async function todaysLogAndProfile() {
  const today = todayISO();
  let todaysLog: DailyLog | undefined;
  let appState: { profile: import('@/types/models').Profile | null; cycleLogs: import('@/types/models').CycleLog[] } | null = null;
  try {
    const raw = await import('@/lib/stores/useDailyLog');
    todaysLog = raw.useDailyLog.getState().logs[today];
  } catch {}
  try {
    const app = await import('@/lib/stores/useAppStore');
    const st = app.useAppStore.getState();
    appState = { profile: st.profile, cycleLogs: st.cycleLogs };
  } catch {}
  return { today, todaysLog, appState };
}

/** Energy (1–5) and mood key — only when she switched on "Energy & mood detail" and logged today. */
function energyMoodFields(link: PartnerLink, log: DailyLog | undefined) {
  const on = link.shareEnergyMood && !!log;
  return {
    shared_energy: on && log!.energy >= 1 && log!.energy <= 5 ? log!.energy : null,
    shared_mood: on && log!.mood ? log!.mood : null,
  };
}

/** Recompute and republish the digested summary — only fields the user has toggled on are written. */
export async function publishDigestedStatus(link: PartnerLink, prediction: Prediction): Promise<void> {
  if (!isSupabaseConfigured || link.status !== 'active') return;
  const { today, todaysLog, appState } = await todaysLogAndProfile();
  const digest = computeDigestedStatus(prediction, todaysLog);

  // The next 7 days, only with her phase shared AND a reliable estimate.
  let outlook: OutlookDay[] | null = null;
  const profile = appState?.profile;
  if (link.sharePhase && profile && appState) {
    const { phaseReliability } = await import('@/lib/adaptive/mode');
    const starts = appState.cycleLogs.map((c) => c.startDate).filter(Boolean);
    if (phaseReliability(profile, appState.cycleLogs) === 'reliable' && starts.length) {
      outlook = partnerOutlook({
        lastPeriodStart: [...starts].sort().reverse()[0],
        avgCycleLength: profile.avgCycleLength,
        avgPeriodLength: profile.avgPeriodLength,
        periodStarts: starts,
        todayISO: today,
        cycleLengthPreference: profile.cycleLengthPreference,
      });
    }
  }

  await updateLink(
    link.id,
    {
      shared_phase: link.sharePhase ? digest.phase : null,
      shared_tough_day: link.shareToughDay ? digest.toughDay : null,
      shared_message: link.shareToughDay ? digest.message : null,
      shared_updated_at: new Date().toISOString(),
      sharer_name: firstName(profile?.name),
      ...energyMoodFields(link, todaysLog),
      shared_outlook: outlook,
    },
    NEW_COLUMNS,
  );
}

/**
 * For irregular / perimenopause users: no cycle phase is ever shared. Her
 * partner reads a message built only from how she says she is today.
 */
export async function publishAdaptiveStatus(link: PartnerLink): Promise<void> {
  if (!isSupabaseConfigured || link.status !== 'active') return;
  const { today, todaysLog, appState } = await todaysLogAndProfile();

  const tone = adaptiveTone(todaysLog ? { energy: todaysLog.energy, mood: todaysLog.mood, sleepQuality: todaysLog.sleepQuality } : null);
  await updateLink(
    link.id,
    {
      shared_phase: null,
      shared_tough_day: link.shareToughDay ? tone === 'tough' : null,
      shared_message: link.shareToughDay ? pickAdaptiveMessage(tone, today) : null,
      shared_updated_at: new Date().toISOString(),
      sharer_name: firstName(appState?.profile?.name),
      ...energyMoodFields(link, todaysLog),
      shared_outlook: null,
    },
    NEW_COLUMNS,
  );
}

/**
 * She stops sharing. The row is kept as 'revoked' with every shared field
 * cleared, so her partner sees "sharing was turned off" instead of the
 * connection silently vanishing.
 */
export async function revokeLink(linkId: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  await updateLink(
    linkId,
    {
      status: 'revoked',
      ended_by: 'sharer',
      ended_at: new Date().toISOString(),
      shared_phase: null,
      shared_tough_day: null,
      shared_message: null,
      shared_energy: null,
      shared_mood: null,
      shared_outlook: null,
    },
    NEW_COLUMNS,
  );
}

/** Her most recent connection that her PARTNER ended (to tell her it happened). */
export async function getMyLastPartnerEnded(): Promise<PartnerLink | null> {
  if (!isSupabaseConfigured) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('partner_links')
    .select('*')
    .eq('user_id', user.id)
    .eq('status', 'revoked')
    .eq('ended_by', 'partner')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return !error && data ? mapRow(data) : null;
}

/** The invite text she sends: how to join, without any app-store guesswork. */
export function inviteMessage(code: string): string {
  return (
    `I'd like you to see how I'm doing on CycleAlign, so you know when I could use some support 💛

` +
    `1. Install CycleAlign: https://apps.apple.com/app/id6788590698 (iPhone) or https://play.google.com/store/apps/details?id=com.cyclealign.app (Android)
` +
    `2. Open it and tap "I'm a partner — I have a code" (on the first screen)
` +
    `3. Enter my code: ${code}

` +
    `The code works for 7 days. You won't be asked anything about periods.`
  );
}

/** The partner ends the connection from their side. */
export async function partnerLeave(): Promise<void> {
  if (!isSupabaseConfigured) return;
  await supabase.rpc('partner_leave');
}

/**
 * The partner's most recent link (active, or one that was turned off), so
 * Partner Home can say "sharing was turned off" rather than nothing.
 */
export async function getMyLatestPartnerLink(): Promise<PartnerLink | null> {
  if (!isSupabaseConfigured) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from('partner_links')
    .select('*')
    .eq('partner_user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? mapRow(data) : null;
}

/** The active link where the signed-in user is the PARTNER (recipient), if any. */
export async function getMyPartnerConnection(): Promise<PartnerLink | null> {
  if (!isSupabaseConfigured) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from('partner_links')
    .select('*')
    .eq('partner_user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  return data ? mapRow(data) : null;
}

export async function sendSupportPing(
  linkId: string,
  toUserId: string,
  message: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { ok: false, error: 'Not available in demo mode.' };
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Please sign in first.' };
  const { error } = await supabase
    .from('partner_support_pings')
    .insert({ link_id: linkId, from_user_id: user.id, to_user_id: toUserId, message });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function fetchUnseenPings(): Promise<{ id: string; message: string }[]> {
  if (!isSupabaseConfigured) return [];
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  // RLS also lets a sender read their own sent pings (for a "sent" history
  // elsewhere) — without this filter, a just-sent still-unseen ping would
  // come back to the SENDER here too, showing up as if their partner had
  // messaged them.
  const { data } = await supabase
    .from('partner_support_pings')
    .select('id, message')
    .eq('to_user_id', user.id)
    .eq('seen', false)
    .order('created_at', { ascending: false });
  return data ?? [];
}

export async function markPingsSeen(ids: string[]): Promise<void> {
  if (!isSupabaseConfigured || ids.length === 0) return;
  await supabase.from('partner_support_pings').update({ seen: true }).in('id', ids);
}
