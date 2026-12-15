import { resetNotificationsForSignOut } from '@/lib/notify/service';
import { useTalkPrefs } from '@/lib/stores/useTalkPrefs';
import { resetShopOrders } from '@/lib/stores/useShopOrders';
import { resetPartnerIntro } from '@/lib/partner/partnerIntro';

/**
 * Everything kept on this device for ONE account, cleared whenever the account
 * changes (sign out, delete, a new account signing in): pending notifications,
 * the notification ledger and preferences, Circle → Talk history / votes, and
 * Circle → Shop orders.
 */
export async function resetAccountScopedData(): Promise<void> {
  useTalkPrefs.getState().reset();
  await resetNotificationsForSignOut();
  await resetShopOrders();
  await resetPartnerIntro();
}
