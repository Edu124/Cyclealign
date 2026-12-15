/**
 * Realistic timing for Dopamine Shop orders. Each stage happens at a real
 * time after the order is placed — the way an online order moves — instead
 * of every stage ticking past in a few seconds:
 *
 *   Order placed      now
 *   Processing        2–6 minutes later
 *   Packed & ready    1½–4 hours later
 *   Shipped           next day, 10 am – 1 pm
 *   Out for delivery  day after, 8:30 – 10 am
 *   Delivered         same day, 12 – 5 pm   (= the estimated delivery date)
 *
 * Times are decided once when the order is placed and saved with it, so the
 * tracker shows the same thing every time it is opened.
 */

export const ORDER_STAGES = [
  { key: 'placed', label: 'Order Placed', emoji: '📋' },
  { key: 'process', label: 'Processing', emoji: '⚙️' },
  { key: 'packed', label: 'Packed & Ready', emoji: '📦' },
  { key: 'shipped', label: 'Shipped', emoji: '🚚' },
  { key: 'delivery', label: 'Out for Delivery', emoji: '🏠' },
  { key: 'delivered', label: 'Delivered', emoji: '🎉' },
] as const;

export type OrderStageKey = (typeof ORDER_STAGES)[number]['key'];

const MIN = 60_000;
const HOUR = 60 * MIN;

function between(rand: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rand() * (hi - lo));
}

/** Local clock time `days` after `from`, at hh:mm plus a random spread (minutes). */
function dayAt(from: number, days: number, hour: number, minute: number, spreadMin: number, rand: () => number): number {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.getTime() + between(rand, 0, spreadMin) * MIN;
}

/** One timestamp (ms) per stage, in order. */
export function planStageTimes(placedAt: number, rand: () => number = Math.random): number[] {
  const placed = placedAt;
  const processing = placed + between(rand, 2, 6) * MIN;
  const packed = placed + between(rand, 90, 240) * MIN;
  const shipped = Math.max(packed + HOUR, dayAt(placed, 1, 10, 0, 180, rand));
  const outForDelivery = Math.max(shipped + 6 * HOUR, dayAt(placed, 2, 8, 30, 90, rand));
  const delivered = Math.max(outForDelivery + 2 * HOUR, dayAt(placed, 2, 12, 0, 300, rand));
  return [placed, processing, packed, shipped, outForDelivery, delivered];
}

/** Index of the latest stage that has happened by `now`. */
export function stageAt(times: number[], now: number): number {
  let i = 0;
  for (let s = 0; s < times.length; s++) if (times[s] <= now) i = s;
  return i;
}

export function isDelivered(times: number[], now: number): boolean {
  return stageAt(times, now) >= ORDER_STAGES.length - 1;
}

/** "Today, 3:42 pm" · "Tomorrow, 10:15 am" · "Wed 17 Dec, 1:05 pm" */
export function stageTimeLabel(at: number, now: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
  const dayDiff = Math.round((startOfDay(at) - startOfDay(now)) / (24 * HOUR));
  if (dayDiff === 0) return `Today, ${time}`;
  if (dayDiff === 1) return `Tomorrow, ${time}`;
  if (dayDiff === -1) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

/** "Wed, 17 Dec" (or "Today" / "Tomorrow") — the day only, for ETAs. */
export function dayLabel(at: number, now: number): string {
  const dayDiff = Math.round((startOfDay(at) - startOfDay(now)) / (24 * HOUR));
  if (dayDiff === 0) return 'Today';
  if (dayDiff === 1) return 'Tomorrow';
  return new Date(at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
