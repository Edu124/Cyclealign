jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

describe('Meta ad measurement', () => {
  beforeEach(() => jest.resetModules());

  it('is a silent no-op on builds without the Meta SDK (old store builds)', () => {
    const { NativeModules } = require('react-native');
    delete NativeModules.FBSettings;
    delete NativeModules.FBAppEventsLogger;
    const meta = require('@/lib/ads/meta');
    expect(meta.metaAvailable()).toBe(false);
    expect(() => meta.logMetaEvent('registration', 'email')).not.toThrow();
    return expect(meta.startMeta()).resolves.toBeUndefined();
  });

  it('sends only the allow-listed event, with no health data, and starts the SDK first', async () => {
    const { NativeModules } = require('react-native');
    const settings = {
      initializeSDK: jest.fn(),
      setAdvertiserTrackingEnabled: jest.fn(async () => true),
      setAdvertiserIDCollectionEnabled: jest.fn(),
      setAutoLogAppEventsEnabled: jest.fn(),
    };
    const logger = { logEvent: jest.fn(), flush: jest.fn() };
    NativeModules.FBSettings = settings;
    NativeModules.FBAppEventsLogger = logger;
    const meta = require('@/lib/ads/meta');
    await meta.startMeta();
    expect(settings.initializeSDK).toHaveBeenCalledTimes(1);
    expect(settings.setAutoLogAppEventsEnabled).toHaveBeenCalledWith(true);

    meta.logMetaEvent('registration', 'google');
    expect(logger.logEvent).toHaveBeenCalledWith('fb_mobile_complete_registration', 0, { fb_registration_method: 'google' });
    const sent = JSON.stringify(logger.logEvent.mock.calls);
    expect(sent).not.toMatch(/period|cycle|phase|mood|symptom|partner/i);
  });

  it('can be switched off remotely', () => {
    const { NativeModules } = require('react-native');
    NativeModules.FBSettings = { initializeSDK: jest.fn() };
    NativeModules.FBAppEventsLogger = { logEvent: jest.fn() };
    const { useFeatureFlags } = require('@/lib/featureFlags');
    useFeatureFlags.getState().apply({ metaEvents: false });
    const meta = require('@/lib/ads/meta');
    meta.logMetaEvent('registration');
    expect(NativeModules.FBAppEventsLogger.logEvent).not.toHaveBeenCalled();
  });
});
