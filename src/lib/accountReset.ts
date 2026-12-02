import { resetNotificationsForSignOut } from '@/lib/notify/service';
import { useTalkPrefs } from '@/lib/stores/useTalkPrefs';

/**
 * Everything kept on this device for ONE account, cleared whenever the account
 * changes (sign out, delete, a new account signing in): pending notifications,
 * the notification ledger and preferences, and Circle → Talk history / votes.
 */
export async function resetAccountScopedData(): Promise<void> {
  useTalkPrefs.getState().reset();
  await resetNotificationsForSignOut();
}
