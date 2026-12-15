import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import { claimExtraSlot, installNotificationHandler } from '@/lib/notify/service';
import { dayLabel, isDelivered, planStageTimes } from '@/lib/shop/orderTimeline';

/**
 * Dopamine Shop orders kept on this device, so "Track order" shows the same
 * order moving through its stages over the next two days (see orderTimeline).
 * Nothing is charged or shipped; nothing leaves the phone.
 */

export interface ShopOrderItem {
  id: string;
  emoji: string;
  name: string;
  qty: number;
}

export interface ShopOrder {
  id: string; // "CA123456"
  placedAt: number;
  stageTimes: number[];
  items: ShopOrderItem[];
  total: number;
}

const NOTIFY_PREFIX = 'shop:';
const MAX_ORDERS = 10;

interface ShopOrdersState {
  orders: ShopOrder[];
  placeOrder: (items: ShopOrderItem[], total: number, now?: number) => ShopOrder;
  reset: () => void;
}

function newOrderId(existing: ShopOrder[]): string {
  let id = '';
  do id = `CA${Math.floor(100000 + Math.random() * 900000)}`;
  while (existing.some((o) => o.id === id));
  return id;
}

export const useShopOrders = create<ShopOrdersState>()(
  persist(
    (set, get) => ({
      orders: [],
      placeOrder: (items, total, now = Date.now()) => {
        const order: ShopOrder = {
          id: newOrderId(get().orders),
          placedAt: now,
          stageTimes: planStageTimes(now),
          items,
          total,
        };
        set((s) => ({ orders: [order, ...s.orders].slice(0, MAX_ORDERS) }));
        scheduleOrderUpdates(order).catch(() => {});
        return order;
      },
      reset: () => set({ orders: [] }),
    }),
    {
      name: 'cyclealign-shop-orders',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ orders: s.orders }),
    },
  ),
);

/** Orders to show a "Track" strip for: still on the way, or delivered in the last day. */
export function ordersToTrack(orders: ShopOrder[], now: number): ShopOrder[] {
  return orders.filter((o) => {
    const deliveredAt = o.stageTimes[o.stageTimes.length - 1];
    return !isDelivered(o.stageTimes, now) || now - deliveredAt < 24 * 3_600_000;
  });
}

// ── Stage notifications (like a real store app) ──────────────────────────────
// Shipped, Out for delivery and Delivered. Only when notifications are already
// allowed, and each one counts against the daily cap and quiet hours, so her
// own cycle messages always come first.

const STAGE_MESSAGES: { stage: number; title: string; body: (o: ShopOrder, eta: string) => string }[] = [
  { stage: 3, title: 'Your treat has shipped 🚚', body: (o, eta) => `Feel-good order #${o.id} is on its way — arriving ${eta}.` },
  { stage: 4, title: 'Out for delivery 🏠', body: (o) => `Feel-good order #${o.id} arrives today.` },
  { stage: 5, title: 'Delivered 🎉', body: (o) => `Feel-good order #${o.id} has arrived. Enjoy every bit of it!` },
];

/** "tomorrow" · "today" · "on Wed, 17 Dec" */
export function etaPhrase(deliveredAt: number, from: number): string {
  const day = dayLabel(deliveredAt, from);
  return day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : `on ${day}`;
}

async function scheduleOrderUpdates(order: ShopOrder): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  installNotificationHandler();
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  const deliveredAt = order.stageTimes[order.stageTimes.length - 1];
  for (const m of STAGE_MESSAGES) {
    const at = new Date(order.stageTimes[m.stage]);
    if (!claimExtraSlot(at)) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `${NOTIFY_PREFIX}${order.id}:${m.stage}`,
      content: { title: m.title, body: m.body(order, etaPhrase(deliveredAt, at.getTime())) },
      trigger: { type: SchedulableTriggerInputTypes.DATE, date: at },
    });
  }
}

/** Sign-out / account switch: forget orders and their pending updates. */
export async function resetShopOrders(): Promise<void> {
  useShopOrders.getState().reset();
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      pending
        .filter((r) => r.identifier.startsWith(NOTIFY_PREFIX))
        .map((r) => Notifications.cancelScheduledNotificationAsync(r.identifier)),
    );
  } catch {}
}
