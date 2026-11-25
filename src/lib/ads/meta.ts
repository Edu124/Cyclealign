import { NativeModules, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { useFeatureFlags } from '@/lib/featureFlags';

/**
 * Meta (Facebook) ad measurement — the ONLY place the app talks to Meta.
 *
 * What Meta receives:
 *  - its automatic events: app install, app open (and store purchases);
 *  - "completed registration" when an account is created.
 * Never: anything about periods, cycle phase, symptoms, mood, check-ins,
 * partner links or any other health data. `logMetaEvent` only accepts the
 * names in ALLOWED_EVENTS, with no parameters beyond the sign-up method.
 *
 * iPhone: the advertising identifier is used only if she allows tracking in
 * Apple's prompt; otherwise Meta gets the events without it.
 *
 * Builds made before the Meta SDK was added have no native module: every call
 * here is then a silent no-op, so an over-the-air update can never crash them.
 * Remote off switch: app_content.feature_flags → "metaEvents": false.
 */

type FBSettingsModule = {
  initializeSDK: () => void;
  setAdvertiserTrackingEnabled: (enabled: boolean) => Promise<boolean>;
  setAdvertiserIDCollectionEnabled: (enabled: boolean) => void;
  setAutoLogAppEventsEnabled: (enabled: boolean) => void;
};
type FBLoggerModule = {
  logEvent: (name: string, valueToSum: number, params: Record<string, string> | null) => void;
  flush: () => void;
};
type ATTModule = {
  getPermissionsAsync: () => Promise<{ status: string; granted: boolean }>;
  requestPermissionsAsync: () => Promise<{ status: string; granted: boolean }>;
};

const ALLOWED_EVENTS = {
  /** Account created (main user or partner). */
  registration: 'fb_mobile_complete_registration',
} as const;
export type MetaEvent = keyof typeof ALLOWED_EVENTS;

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const settings = (native ? NativeModules.FBSettings : null) as FBSettingsModule | null;
const logger = (native ? NativeModules.FBAppEventsLogger : null) as FBLoggerModule | null;

let started = false;

export function metaAvailable(): boolean {
  return !!settings && !!logger && useFeatureFlags.getState().metaEvents !== false;
}

function attModule(): ATTModule | null {
  if (Platform.OS !== 'ios') return null;
  try {
    return requireOptionalNativeModule<ATTModule>('ExpoTrackingTransparency');
  } catch {
    return null;
  }
}

/** Has she allowed tracking on iPhone? Android: true (covered by the Data safety form). */
async function trackingAllowed(): Promise<boolean> {
  if (Platform.OS !== 'ios') return true;
  try {
    const res = await attModule()?.getPermissionsAsync();
    return !!res?.granted;
  } catch {
    return false;
  }
}

/** Starts the SDK once per app launch. Safe to call repeatedly. */
export async function startMeta(): Promise<void> {
  if (started || !metaAvailable()) return;
  started = true;
  try {
    const allowed = await trackingAllowed();
    if (Platform.OS === 'ios') await settings!.setAdvertiserTrackingEnabled(allowed);
    settings!.setAdvertiserIDCollectionEnabled(allowed);
    settings!.initializeSDK();
    // Install / app open (and store purchases) — needed for ad measurement.
    settings!.setAutoLogAppEventsEnabled(true);
  } catch {}
}

/**
 * iPhone only: Apple's "Allow tracking?" prompt, asked once after she has
 * finished setting up (never during onboarding).
 */
export async function askTrackingOnce(): Promise<void> {
  const att = attModule();
  if (!att || !metaAvailable()) return;
  try {
    const current = await att.getPermissionsAsync();
    if (current.status !== 'undetermined') return;
    const res = await att.requestPermissionsAsync();
    await settings!.setAdvertiserTrackingEnabled(!!res.granted);
    settings!.setAdvertiserIDCollectionEnabled(!!res.granted);
  } catch {}
}

/** The only way to send an event to Meta. */
export function logMetaEvent(event: MetaEvent, method?: 'email' | 'google' | 'apple'): void {
  if (!metaAvailable()) return;
  try {
    if (!started) startMeta();
    logger!.logEvent(ALLOWED_EVENTS[event], 0, method ? { fb_registration_method: method } : null);
  } catch {}
}
