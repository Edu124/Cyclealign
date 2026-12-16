import { GUIDES, parseGuideOverrides } from '../content';

describe('page guides', () => {
  it('every page has 1–8 cards with a title and body', () => {
    for (const [id, g] of Object.entries(GUIDES)) {
      expect([id, g.cards.length >= 1 && g.cards.length <= 8]).toEqual([id, true]);
      for (const c of g.cards) {
        expect(c.title.length).toBeGreaterThan(2);
        expect(c.body.length).toBeGreaterThan(10);
        expect(c.body.length).toBeLessThanOrEqual(280);
      }
    }
  });

  it('remote overrides keep valid cards only and ignore unknown pages', () => {
    const o = parseGuideOverrides({
      home: [{ title: 'Hi', body: 'A body long enough to show.' }, { title: '' }, 'junk'],
      nope: [{ title: 'x', body: 'y' }],
      calendar: 'not a list',
    });
    expect(Object.keys(o)).toEqual(['home']);
    expect(o.home).toEqual([{ icon: '✨', title: 'Hi', body: 'A body long enough to show.', where: undefined }]);
    expect(parseGuideOverrides(null)).toEqual({});
  });
});
