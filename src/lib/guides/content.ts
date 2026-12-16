/**
 * Page guides — "what is this page for?" cards, shown once per page and
 * again from the "?" button or About → "Show page guides again".
 *
 * All wording lives here so it can be reviewed in one place. The client can
 * also override any page's cards WITHOUT an app update: add a row to
 * `app_content` with key `page_guides` and data like
 *   {"home": [{"icon": "🔋", "title": "…", "body": "…", "where": "…"}]}
 * (only listed pages change; bad entries are ignored).
 */
export type GuideId =
  | 'home'
  | 'home-adaptive'
  | 'insights'
  | 'insights-adaptive'
  | 'calendar'
  | 'calendar-adaptive'
  | 'circle-talk'
  | 'circle-blog'
  | 'circle-shop'
  | 'circle-partner'
  | 'discover'
  | 'about'
  | 'check-in'
  | 'task-sync'
  | 'personalize'
  | 'coach'
  | 'partner-home';

export interface GuideCard {
  icon: string;
  title: string;
  body: string;
  /** Where to find / tap it (optional). */
  where?: string;
}

export interface Guide {
  title: string;
  cards: GuideCard[];
}

export const GUIDES: Record<GuideId, Guide> = {
  home: {
    title: 'Home',
    cards: [
      {
        icon: '🔋',
        title: "Today's energy",
        body: 'Your likely energy today, from your cycle day and your check-ins. "Focus on", "Good for" and "Save for later" turn it into a quick plan.',
        where: 'The big card at the top.',
      },
      {
        icon: '✎',
        title: 'Keep your dates right',
        body: 'Everything in the app follows your period dates — phases, calendar, messages and partner updates. If your period started, or a date looks wrong, fix it here.',
        where: 'Tap ✎ next to the day number.',
      },
      {
        icon: '🧭',
        title: 'Your leadership state',
        body: "Today's capacity, your strongest time window and how ready you are for big decisions. Optimize My Day gives suggestions — nothing changes unless you say so.",
        where: 'Below the energy card.',
      },
      {
        icon: '📝',
        title: 'Quick Log',
        body: 'Tap your energy and mood — it takes seconds. The more you log, the more personal your insights, patterns and daily message become.',
        where: 'Scroll down on Home.',
      },
      {
        icon: '🌿',
        title: 'Ask Align',
        body: 'Your AI coach for planning your day, decisions, energy and symptoms. 5 questions a day.',
        where: 'Tap "Ask Align ✨" lower down on Home.',
      },
    ],
  },
  // Irregular-cycle / perimenopause experience: built from check-ins, no phases.
  'home-adaptive': {
    title: 'Home',
    cards: [
      {
        icon: '🧭',
        title: 'Your leadership state',
        body: "Built from how you feel and work — not a cycle date. Today's capacity, your strongest time window and how ready you are for big decisions.",
        where: 'Tap Optimize My Day for suggestions — nothing changes unless you say so.',
      },
      {
        icon: '📝',
        title: 'Quick Log',
        body: 'Tap your energy and mood — it takes seconds. Your check-ins are what make this page personal.',
      },
      {
        icon: '📈',
        title: 'Your patterns',
        body: 'As you log, CycleAlign spots your own patterns — like the times your focus is strongest.',
      },
      {
        icon: '✅',
        title: "Today's tasks",
        body: 'Add what you need to get done today, then tell us how it went.',
      },
      {
        icon: '🌿',
        title: 'Ask Align',
        body: 'Your AI coach for planning your day, week and decisions. 5 questions a day.',
        where: 'Tap "Ask Align ✨" at the bottom.',
      },
    ],
  },
  'insights-adaptive': {
    title: 'Insights',
    cards: [
      {
        icon: '💡',
        title: 'Your insights',
        body: 'Patterns from your own check-ins — no cycle dates needed. They get sharper the more you log.',
      },
      {
        icon: '🩺',
        title: 'A record for your doctor',
        body: 'A private summary of what you have logged. Share it with a clinician only if you choose.',
        where: 'Tap "Share summary".',
      },
      {
        icon: '🔄',
        title: 'Update your answers',
        body: 'If your situation changes, update your answers and your recommendations will follow.',
      },
    ],
  },
  'calendar-adaptive': {
    title: 'Calendar',
    cards: [
      {
        icon: '🎯',
        title: 'Your strongest windows',
        body: 'The times of the week when you tend to feel and work at your best, learned from your check-ins.',
      },
      {
        icon: '🔗',
        title: 'Connect your calendar',
        body: 'See your meetings next to your strongest windows. CycleAlign may suggest moving something — you always decide.',
        where: 'Tap "Connect" at the top.',
      },
    ],
  },
  insights: {
    title: 'Insights',
    cards: [
      {
        icon: '📍',
        title: 'Where you are',
        body: 'The timeline shows the four phases of your cycle and marks "You\'re here", with your cycle day at the top.',
      },
      {
        icon: '💡',
        title: 'Your insights',
        body: 'Patterns from your own check-ins, like your strongest decision windows. They get sharper the more you log.',
      },
      {
        icon: '🌸',
        title: 'Each phase explained',
        body: 'What each phase usually means for energy, focus and mood, with ideas to make the most of it.',
        where: 'Scroll down to the phase cards.',
      },
      {
        icon: '🩺',
        title: 'A record for your doctor',
        body: 'A private summary of your cycle and what you have logged. Share it with a clinician only if you choose.',
        where: 'Tap "Share summary".',
      },
    ],
  },
  calendar: {
    title: 'Calendar',
    cards: [
      {
        icon: '🗓️',
        title: 'Your month in colours',
        body: 'Each day is coloured by its expected phase, so you can see your month at a glance. Tap a day to see what is planned.',
      },
      {
        icon: '🎯',
        title: 'Plan around your cycle',
        body: 'Your best windows for presenting, starting new work, finishing and reflecting — "Now" shows the one you are in.',
        where: 'Tap a window for task ideas for your role.',
      },
      {
        icon: '🔗',
        title: 'Connect your calendar',
        body: 'See your meetings next to your phases. CycleAlign may suggest moving something to a better day — you always decide.',
        where: 'Tap "Connect" at the top.',
      },
      {
        icon: '✎',
        title: 'Dates look off?',
        body: 'The calendar follows your period dates. If something looks wrong, update your last period on Home with ✎.',
      },
    ],
  },
  'circle-talk': {
    title: 'Talk',
    cards: [
      {
        icon: '💬',
        title: 'Weekly question',
        body: 'A new community question each week. Vote in the poll — only totals are shown, never who voted. Tap another option to change your vote.',
      },
      {
        icon: '✏️',
        title: 'Share something',
        body: 'Ask a question or share what helps you. You can choose to post as "Anonymous".',
        where: 'Tap ✏️ or "Share something".',
      },
      {
        icon: '🤍',
        title: 'React and reply',
        body: 'Support others with a reaction or a reply. Tap a post to see its replies.',
      },
      {
        icon: '🛡️',
        title: 'Stay safe',
        body: 'Tap ⋯ on any post to report it or hide posts from someone. Reports are reviewed by our team.',
      },
    ],
  },
  'circle-blog': {
    title: 'Blog',
    cards: [
      {
        icon: '📰',
        title: 'Short reads',
        body: 'Articles on cycles, energy, work and wellbeing, written to be read in a few minutes.',
        where: 'Tap an article to open it.',
      },
    ],
  },
  'circle-shop': {
    title: 'Shop',
    cards: [
      {
        icon: '🛍️',
        title: 'Dopamine Shop',
        body: 'Small treats and comfort bundles, with picks for your current phase shown first.',
      },
      {
        icon: '🔎',
        title: 'Find what you like',
        body: 'Use the filters for price, rating, dietary preference and more. Add to cart, then follow the steps to delivery.',
      },
    ],
  },
  'circle-partner': {
    title: 'Partner',
    cards: [
      {
        icon: '💛',
        title: 'Invite your partner',
        body: 'Create a code and send it to your partner. They get a short daily note on how to support you.',
        where: 'Tap "Generate invite code".',
      },
      {
        icon: '🔒',
        title: 'You choose what they see',
        body: 'Pick what to share: your phase, a heads-up on tough days, or your energy and mood. They never see your period dates or symptoms. Disconnect any time.',
        where: 'Tap "See what they\'ll see" for a preview.',
      },
      {
        icon: '🤝',
        title: 'Support someone',
        body: 'If someone invited you, enter their code here. You can also send and receive quick support messages.',
      },
    ],
  },
  discover: {
    title: 'Discover',
    cards: [
      {
        icon: '✨',
        title: 'Coming soon',
        body: 'Each card is a feature we are building — sleep, moods, nutrition, wearables, expert talks and more.',
        where: 'Tap a card to flip it and see what it will do.',
      },
      {
        icon: '🌿',
        title: 'Looking for Align?',
        body: 'Your AI coach is ready now on Home — tap "Ask Align ✨".',
      },
    ],
  },
  about: {
    title: 'About',
    cards: [
      {
        icon: '🙋',
        title: 'Personalized for you',
        body: 'What you have told us about your cycle and life stage. Update it any time — recommendations follow your answers.',
      },
      {
        icon: '🔔',
        title: 'Daily notifications',
        body: 'Turn your daily message on or off. "Time, reminders & privacy" lets you choose when it arrives and what the lock screen shows.',
      },
      {
        icon: '❓',
        title: 'See these tips again',
        body: 'Every page has a ? button at the top. You can also replay all page guides from here.',
        where: 'Tap "Show page guides again".',
      },
      {
        icon: '🔐',
        title: 'Your account',
        body: 'Change your password, sign out, or delete your account and data.',
        where: 'At the bottom of this page.',
      },
    ],
  },
  'check-in': {
    title: 'Check-in',
    cards: [
      {
        icon: '📝',
        title: 'Under a minute',
        body: 'Log energy, mood, sleep, focus and symptoms. Everything is optional — skip anything you like.',
      },
      {
        icon: '🔁',
        title: 'Why it helps',
        body: 'Your check-ins shape your daily message, your insights and the advice Align gives you.',
      },
    ],
  },
  'task-sync': {
    title: 'Task Sync',
    cards: [
      {
        icon: '🧩',
        title: 'Check your timing',
        body: 'Pick the kind of task and when you plan it. We show whether the timing looks great, manageable or tough — and how to approach it.',
      },
      {
        icon: '🔒',
        title: 'Private labels',
        body: 'The task label is optional and stays private to you.',
      },
    ],
  },
  personalize: {
    title: 'Personalize',
    cards: [
      {
        icon: '🔄',
        title: 'Your rhythm',
        body: 'Set your usual cycle and period length. If you know your cycle length, the app uses your number.',
      },
      {
        icon: '💡',
        title: 'Suggestions from your logs',
        body: 'If your logged periods point to a different length, we show it here as a suggestion — you decide whether to use it.',
      },
      {
        icon: '🎯',
        title: 'Tune your recommendations',
        body: 'Your answers about predictability and life stage change the tips, insights and messages you get.',
      },
    ],
  },
  coach: {
    title: 'Align',
    cards: [
      {
        icon: '🌿',
        title: 'Your AI coach',
        body: 'Ask about planning your day, big decisions, energy, sleep, mood or symptoms. Align uses what you have logged.',
      },
      {
        icon: '⏳',
        title: '5 questions a day',
        body: 'Your questions refresh every day.',
      },
      {
        icon: '🩺',
        title: 'Not a doctor',
        body: 'Align never diagnoses. For anything that sounds medical, it will tell you to see a doctor.',
      },
    ],
  },
  'partner-home': {
    title: 'Partner Home',
    cards: [
      {
        icon: '💛',
        title: 'Her daily note',
        body: 'A short note on how she may be feeling today and how you can help — only what she chooses to share.',
      },
      {
        icon: '📅',
        title: 'Coming up',
        body: 'A gentle look at the next few days, so you can plan support ahead.',
      },
      {
        icon: '🤝',
        title: 'Send support',
        body: 'Send a quick message or write your own to let her know you are there.',
      },
    ],
  },
};

const MAX_CARDS = 8;
const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

/** Validates the remote `page_guides` override; anything malformed is dropped. */
export function parseGuideOverrides(raw: unknown): Partial<Record<GuideId, GuideCard[]>> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Partial<Record<GuideId, GuideCard[]>> = {};
  for (const id of Object.keys(GUIDES) as GuideId[]) {
    const list = (raw as Record<string, unknown>)[id];
    if (!Array.isArray(list)) continue;
    const cards: GuideCard[] = [];
    for (const c of list.slice(0, MAX_CARDS)) {
      if (!c || typeof c !== 'object') continue;
      const o = c as Record<string, unknown>;
      const title = str(o.title, 60);
      const body = str(o.body, 280);
      if (!title || !body) continue;
      cards.push({ icon: str(o.icon, 4) ?? '✨', title, body, where: str(o.where, 120) ?? undefined });
    }
    if (cards.length) out[id] = cards;
  }
  return out;
}
