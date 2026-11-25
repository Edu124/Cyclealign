import { useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname } from 'expo-router';
import * as Updates from 'expo-updates';
import { Button } from '@/components/ui';
import { useAppStore } from '@/lib/stores/useAppStore';
import { palette, radius, shadow, spacing } from '@/theme';

/** Right after launch she has not started anything yet, so switching code is invisible. */
const LAUNCH_WINDOW_MS = 20_000;

/** Screens where a reload loses nothing: the splash gate, the welcome screen, Home, Partner Home. */
export function isSafeToReload(pathname: string): boolean {
  return pathname === '/' || pathname === '/onboarding/welcome' || pathname === '/today' || pathname === '/partner';
}

/**
 * Keeps installs on the latest code without "close and reopen".
 *
 * A fresh install starts on the code built into the store version. The update
 * check on launch only waits a few seconds; a bigger download keeps going in
 * the background and used to wait for the NEXT launch. Now:
 *  1. The new update is downloaded straight away, in the background.
 *  2. Once it is downloaded, the app switches to it by itself if she has only
 *     just opened the app and is on a screen where nothing can be lost.
 *  3. Otherwise a small "Update ready" card offers it; if she taps Later, it is
 *     applied quietly the next time she comes back to the app (signed-in users
 *     only, so onboarding answers and a sign-in in progress are never lost).
 */
export function UpdatePrompt() {
  const [ready, setReady] = useState(false);
  const [applying, setApplying] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const pathname = usePathname();
  const startedAt = useRef(Date.now());
  const enabled = Platform.OS !== 'web' && Updates.isEnabled;
  const { isUpdatePending } = Updates.useUpdates();
  const pending = enabled && (isUpdatePending || downloaded);

  // 1. Download any newer update in the background right away.
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const check = await Updates.checkForUpdateAsync();
        if (!check.isAvailable || cancelled) return;
        const result = await Updates.fetchUpdateAsync();
        if (result.isNew && !cancelled) setDownloaded(true);
      } catch {
        // No network, already downloading, or a transient error: stay quiet.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Downloaded: switch now if nothing can be lost, else offer it.
  useEffect(() => {
    if (!pending) return;
    const justOpened = Date.now() - startedAt.current < LAUNCH_WINDOW_MS;
    if (justOpened && isSafeToReload(pathname)) {
      Updates.reloadAsync().catch(() => setReady(true));
    } else {
      setReady(true);
    }
  }, [pending]);

  // 3. "Later": apply on her next return to the app (signed-in users only).
  useEffect(() => {
    if (!pending) return;
    const sub = AppState.addEventListener('change', (state) => {
      const { profile, onboardingComplete } = useAppStore.getState();
      if (state === 'active' && profile && onboardingComplete) Updates.reloadAsync().catch(() => {});
    });
    return () => sub.remove();
  }, [pending]);

  async function applyUpdate() {
    setApplying(true);
    try {
      if (!pending) await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch {
      setApplying(false);
    }
  }

  if (!ready) return null;

  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Text style={styles.emoji}>✨</Text>
          </View>
          <Text style={styles.title}>Update ready</Text>
          <Text style={styles.subtitle}>
            A new version of CycleAlign is ready. Restart now to get the latest improvements — it only takes a second.
          </Text>
          <Button
            label={applying ? 'Updating…' : 'Restart now'}
            onPress={applyUpdate}
            loading={applying}
            style={styles.btn}
          />
          {!applying && (
            <Pressable onPress={() => setReady(false)} hitSlop={12}>
              <Text style={styles.later}>Later</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(47,42,37,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.line,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.xs,
    ...shadow.soft,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
    backgroundColor: palette.lavender + '33',
  },
  emoji: { fontSize: 30 },
  title: { fontSize: 20, fontWeight: '800', color: palette.ink, textAlign: 'center' },
  subtitle: {
    fontSize: 14,
    color: palette.inkSoft,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  btn: { width: '100%' },
  later: { fontSize: 13, fontWeight: '600', color: palette.muted, marginTop: spacing.xs },
});
