import { dayLabel, isDelivered, ORDER_STAGES, planStageTimes, stageAt, stageTimeLabel } from '@/lib/shop/orderTimeline';

const MIN = 60_000;
const HOUR = 60 * MIN;

function at(y: number, mo: number, d: number, h: number, m = 0) {
  return new Date(y, mo - 1, d, h, m).getTime();
}

describe('order timeline', () => {
  const rands = [() => 0, () => 0.5, () => 0.999];

  it.each([
    ['afternoon', at(2026, 12, 15, 15, 40)],
    ['late night', at(2026, 12, 15, 23, 50)],
    ['early morning', at(2026, 12, 16, 0, 30)],
  ])('stages are spread over ~2 days, in order (%s order)', (_label, placed) => {
    for (const rand of rands) {
      const t = planStageTimes(placed, rand);
      expect(t).toHaveLength(ORDER_STAGES.length);
      for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
      expect(t[1] - t[0]).toBeGreaterThanOrEqual(2 * MIN);
      expect(t[1] - t[0]).toBeLessThanOrEqual(6 * MIN);
      expect(t[2] - t[0]).toBeGreaterThanOrEqual(90 * MIN);
      expect(t[2] - t[0]).toBeLessThanOrEqual(4 * HOUR);
      // Shipped the next calendar day, delivered the day after.
      const day = (ms: number) => new Date(ms).toDateString();
      const d1 = new Date(placed); d1.setDate(d1.getDate() + 1);
      const d2 = new Date(placed); d2.setDate(d2.getDate() + 2);
      expect(day(t[3])).toBe(d1.toDateString());
      expect(day(t[5])).toBe(d2.toDateString());
      expect(new Date(t[5]).getHours()).toBeGreaterThanOrEqual(12);
      expect(new Date(t[5]).getHours()).toBeLessThan(17);
    }
  });

  it('does not jump ahead: right after placing only "Order Placed" is done', () => {
    const placed = at(2026, 12, 15, 15, 0);
    const t = planStageTimes(placed, () => 0.5);
    expect(stageAt(t, placed)).toBe(0);
    expect(stageAt(t, placed + 10 * MIN)).toBe(1);
    expect(stageAt(t, placed + 5 * HOUR)).toBe(2);
    expect(stageAt(t, at(2026, 12, 16, 18, 0))).toBe(3);
    expect(isDelivered(t, at(2026, 12, 17, 11, 0))).toBe(false);
    expect(isDelivered(t, at(2026, 12, 17, 20, 0))).toBe(true);
  });

  it('labels days and times like a store app', () => {
    const now = at(2026, 12, 15, 15, 0);
    expect(stageTimeLabel(at(2026, 12, 15, 15, 42), now)).toMatch(/^Today, 3:42\s?pm$/);
    expect(stageTimeLabel(at(2026, 12, 16, 10, 5), now)).toMatch(/^Tomorrow, 10:05\s?am$/);
    expect(dayLabel(at(2026, 12, 16, 10, 5), now)).toBe('Tomorrow');
    expect(dayLabel(at(2026, 12, 17, 13, 0), now)).toMatch(/17 Dec/);
  });
});
