/**
 * Apps Superior Niko may look into, all in the same way: the person makes a code in the app and types it on that app's
 * page here; the app then answers the few questions below, in its own words, and nothing else (apps/api/src/look.ts).
 * The rule: whatever the person can see in the app, Niko can too, including what others shared with them there. Only keys,
 * passwords and passcodes stay out. What is private is marked `private`: Niko shows it to the person itself, and its AI
 * reads it only once they have said yes for that app.
 * Niko looks; the one thing it can add is today's card in Astro, from the card the person taps (`draw`) or, if they switched that on, for their morning message. A new app needs
 * an entry here and the same three calls: POST exchange {code} -> {token}; POST ask {ask, name, tz} -> {say, rows, next?};
 * DELETE -> the link ends. `next` is a key of the app's own `next` list below, sent when the answer is "nothing yet".
 */
export interface LookAsk { key: string; label: string; note: string; /** When Niko should ask it. */ when: string; /** What the name in it is, if it takes one. */ name?: string; /** Private: the AI reads it only if the person said so for this app. */ private?: true }
export interface LookApp { name: string; api: string; /** The app's page where the code is made. It shows its Superior Niko section only when opened from here. */ open: string; /** Anything to know before opening it. */ tip?: string; example: string; asks: LookAsk[]; never: string[]; /** What to offer when there is nothing yet: a screen of the app (screens.ts; else its front page), or Astro's `draw`. */ next?: Record<string, string>; /** The question Niko asks by itself while Home is open (its rows are what waits), and how the person would ask it. */ soon?: { ask: string; say: string; /** What is most pressing comes first: 1, a deadline; 2, someone is waiting; 3, the rest. */ rank: number; /** Why it is worth doing now, said when the person asks. */ why: string }; /** What Niko sends of it to the person's Telegram, if they switched that on: always while something is there, or only when the answer changed. `plain` is said instead while names are off; `totals`: the answer never holds a name. */ tell?: { ask: string; on: 'always' | 'change'; plain: string; totals?: true } }

/** Each app's own page for linking, shown here in a frame. Only these may be framed (the policy in apps/api/src/index.ts), and each lets only this address frame it. */
export const LINK: Record<string, string> = {
  ...Object.fromEntries(['astro', 'zotikos', 'zorion', 'morpho', 'zeno', 'digibook', 'zephyr', 'zia'].map((s) => [s, `https://${s}app.midnightpoetry.studio/niko-link`])),
  zorix: 'https://zorixapp.midnightpoetry.studio/link',
};

/** The apps that open inside Niko, by the address each is at. Each lets only this app show it (`frame-ancestors` there). */
export const INSIDE: Record<string, string> = {
  ...Object.fromEntries(Object.entries(LINK).map(([s, u]) => [s, new URL(u).origin])),
  zora: 'https://zoraapp.midnightpoetry.studio',
  niko: 'https://nikoapp.midnightpoetry.studio',
  irori: 'https://irori.midnightpoetry.studio',
  metadosi: 'https://metadosi.midnightpoetry.studio',
  sxingxian: 'https://sxingxian.com',
};
/** Those of them that are apps, not only pages to read: they may ask for the camera, the microphone and the like. */
export const INSIDE_APPS = Object.values(INSIDE).filter((o) => o.endsWith('app.midnightpoetry.studio'));
/** Whether an app opens inside Niko. Not one the studio calls "Coming soon": there is nothing at its address yet. */
export const opensInside = (a: { slug: string; label: string }) => Object.hasOwn(INSIDE, a.slug) && a.label !== 'Coming soon';

export const LOOK: Record<string, LookApp> = {
  astro: {
    name: 'Astro', api: 'https://astroapp.midnightpoetry.studio/api/niko', open: '/account', example: 'What’s my card today?',
    asks: [
      { key: 'today', label: 'Today’s cards', note: 'Their names and three words', when: 'what card they drew today, what it means, or drawing today’s card (they then pick one on screen)' },
      { key: 'recent', label: 'Your latest readings', note: 'The day and the names of the cards', when: 'their last or recent readings or cards' },
      { key: 'journal', label: 'Your whole journal', note: 'Your notes and questions, and readings you marked private or paid for', when: 'their tarot journal, or what they noted or asked in a reading', private: true },
      { key: 'born', label: 'Your birth details', note: 'And your chart and numbers', when: 'when or where they were born, their birth chart or life path number', private: true },
    ],
    never: ['Your sign-in and payment details'],
    next: { draw: 'Pick a card' },
  },
  zotikos: {
    name: 'Zotikos', api: 'https://zotikosapi.midnightpoetry.studio/v1/niko', open: '/account/privacy', example: 'Who owes me for the Japan trip?',
    asks: [
      { key: 'trips', label: 'Your trips', note: 'Their dates and what they have cost', when: 'which trips they have, are on, or have coming' },
      { key: 'spent', label: 'What a trip has cost', note: 'In all, your share, and by kind', when: 'how much a trip has cost, or how much they spent on one', name: 'the trip' },
      { key: 'owed', label: 'Who owes whom', note: 'What is left to settle on a trip', when: 'who owes whom, or what they owe or are owed, for a trip or travel', name: 'the trip' },
      { key: 'expenses', label: 'Single expenses', note: 'Who paid, and what a receipt says', when: 'the expenses on a trip, one of them, who paid for it, or what is on its receipt', name: 'the trip, or the expense', private: true },
      { key: 'daily', label: 'Daily spending', note: 'This month, and what is left of your budget', when: 'their everyday spending this month, or what is left of their Daily budget', private: true },
    ],
    never: ['Payment details'],
    tell: { ask: 'trips', on: 'change', plain: 'Something changed in your trips.' },
    next: { 'new-trip': 'Start a trip', receipt: 'Scan the first receipt' },
  },
  zorion: {
    name: 'Zorion', api: 'https://zorionapp.midnightpoetry.studio/api/niko', open: '/account', example: 'Who is coming to pizza night?',
    asks: [
      { key: 'coming', label: 'Your meetups', note: 'When, where, and how many are going', when: 'which meetups they have coming, or when or where one is' },
      { key: 'who', label: 'Who is coming', note: 'Names only for meetups you host', when: 'who is coming to a meetup, or who hasn’t replied', name: 'the meetup' },
      { key: 'votes', label: 'What people voted for', note: 'The date and the place, as you see them', when: 'how the vote for a meetup’s date or place is going', name: 'the meetup', private: true },
      { key: 'trip', label: 'How everyone gets there', note: 'Your trip, and for meetups you host how far each person is', when: 'how long their trip to a meetup is, or how far everyone has to come', name: 'the meetup', private: true },
    ],
    never: ['Where a guest starts from: Zorion keeps that from you too', 'Emails and meetup links'],
    tell: { ask: 'coming', on: 'change', plain: 'Something changed in your meetups.' },
    next: { new: 'Plan a meetup' },
  },
  morpho: {
    name: 'Morpho', api: 'https://morphoapp.midnightpoetry.studio/v2/niko', open: '/settings/security', example: 'How did my last poll go?',
    asks: [
      { key: 'scheduled', label: 'What is scheduled', note: 'The titles and when they go out', when: 'which polls or posts are scheduled, or what goes out next' },
      { key: 'results', label: 'How a poll went', note: 'The votes for each choice', when: 'how a poll went or is going', name: 'the poll’s title or question' },
      { key: 'channels', label: 'Your channels', note: 'Their names, and what last went to each', when: 'which channels they have connected, or whether a post failed to go out', private: true },
    ],
    never: ['Your channels’ keys and your API keys', 'Who voted: Morpho doesn’t show it'],
    tell: { ask: 'scheduled', on: 'change', plain: 'Something changed in what is scheduled.' },
    next: { compose: 'Make a poll' },
  },
  zeno: {
    name: 'Zeno', api: 'https://zenoapi.midnightpoetry.studio/v1/niko', open: '/settings/data', tip: 'On a computer, Zeno needs Plus. With a free account, do this on your phone.', example: 'Who hasn’t paid me yet?',
    asks: [
      { key: 'open', label: 'Your open bills', note: 'What is still to come, and what you owe', when: 'which split bills are still open, or what they owe or are owed for bills' },
      { key: 'unpaid', label: 'Who hasn’t paid', note: 'Each person, and what for', when: 'who hasn’t paid them back for a bill', name: 'the person or the bill’s place' },
      { key: 'items', label: 'What was ordered', note: 'And who had it, on one bill', when: 'what was ordered or who had what on a bill', name: 'the bill’s place', private: true },
    ],
    never: ['Payment details', 'Emails and usernames'],
    tell: { ask: 'unpaid', on: 'change', plain: 'Something changed in who still has to pay you.' },
    soon: { ask: 'unpaid', say: 'Who hasn’t paid me yet?', rank: 3, why: 'This is money you’re still owed.' },
  },
  digibook: {
    name: 'digibook', api: 'https://digibookapp.midnightpoetry.studio/api/niko', open: '/settings', example: 'How far am I in my book?',
    asks: [
      { key: 'reading', label: 'What you’re reading', note: 'The titles and how far you are', when: 'which book they are reading, or how far they are in one', name: 'the book' },
      { key: 'notes', label: 'Your highlights and notes', note: 'The latest, in one book or all', when: 'what they highlighted or noted in a book', name: 'the book', private: true },
    ],
    never: ['The rest of a book’s text', 'Where your files are kept'],
    tell: { ask: 'reading', on: 'change', plain: 'You’re further in your book.' },
    next: { library: 'Choose a book' },
  },
  zorix: {
    name: 'Zorix', api: 'https://zorixapp.midnightpoetry.studio/api/niko', open: '/settings', tip: 'Only the owner of Zorix can.', example: 'What is waiting for me in Zorix?',
    asks: [
      { key: 'waiting', label: 'What is waiting for you', note: 'Posts, campaigns, books, questions and replies', when: 'what is waiting for them, needs their OK or needs an answer in Zorix' },
      { key: 'today', label: 'What your agents did today', note: 'Each agent and its latest work', when: 'what their agents, bots or team did or finished today' },
      { key: 'posts', label: 'Which posts go out', note: 'The channel and the time', when: 'which marketing posts are scheduled or go out next from Zorix' },
      { key: 'desk', label: 'My desk', note: 'Your goals, check-ins and your mentor', when: 'their goals, their mentor, or anything on My desk', private: true },
    ],
    never: ['Your keys and sign-ins', 'Approving, posting or paying: that stays with you, in Zorix'],
    next: { channels: 'Plan a post', desk: 'Open My desk' },
    tell: { ask: 'waiting', on: 'always', plain: 'Something is waiting for you.', totals: true },
    soon: { ask: 'waiting', say: 'What is waiting for me in Zorix?', rank: 2, why: 'Your bots have left this for you to decide.' },
  },
  zephyr: {
    name: 'Zephyr', api: 'https://zephyrapp.midnightpoetry.studio/api/v1/niko', open: '/settings/security', tip: 'Zephyr may ask you to sign in again first.', example: 'When does my Bali link end?',
    asks: [
      { key: 'albums', label: 'Your albums', note: 'Yours and the ones shared with you', when: 'which photo albums they have, or how many photos are in one', name: 'the album' },
      { key: 'shared', label: 'What you have shared', note: 'Each link, when it ends and how often it was opened', when: 'which photos or albums they shared, or when a share link ends', name: 'the shared album' },
      { key: 'ending', label: 'Links about to end', note: 'In the next three days', when: 'which share links end soon' },
      { key: 'picks', label: 'What guests picked', note: 'Their names, how many photos, and their notes', when: 'which photos guests picked, or what a guest wrote', name: 'the shared album', private: true },
      { key: 'people', label: 'People in your photos', note: 'The names you gave them, and how many photos', when: 'who is in their photos, or how many photos they have of someone', name: 'the person', private: true },
      { key: 'library', label: 'How full it is', note: 'Photos and storage', when: 'how many photos they have, or how much photo storage is left' },
    ],
    never: ['Passcodes and the links themselves', 'The pictures: those open in Zephyr'],
    next: { albums: 'Make an album', shared: 'Share some photos', people: 'Name someone', library: 'Add photos' },
    tell: { ask: 'ending', on: 'always', plain: 'A share link ends in the next three days.' },
    soon: { ask: 'ending', say: 'Which of my share links end soon?', rank: 1, why: 'After that, the people you shared with can’t open it any more.' },
  },
};

/** What waits in an app, as one thing to do and the reason for it. `about`: which one, in its own words. */
export interface Begin { text: string; about?: string; why: string }
/** Zorix's own names for what waits (its worker/src/niko.ts), the most pressing first: a bot that has stopped, then what can't go out. */
const ZORIX_FIRST: [RegExp, string, string][] = [
  [/^Engineering has a question$/, 'Answer Engineering’s question.', 'Engineering has stopped on this until you answer.'],
  [/^Post for (.+)$/, 'Decide on the post for $1.', 'It can’t go out until you say yes.'],
  [/^Reply to (.+)$/, 'Decide on the reply to $1.', 'Someone wrote to you, and the answer is held until you say yes.'],
  [/^Forum draft$/, 'Decide on a forum draft.', 'It’s held until you say yes.'],
  [/^Engineering$/, 'Decide on an engineering item.', 'Engineering can’t go on with it without you.'],
  [/^Marketing line$/, 'Decide on a campaign.', 'Marketing can’t go on with it without you.'],
  [/^Publishing$/, 'Decide on a publication.', 'Publishing can’t go on with it without you.'],
  [/^Team talk$/, 'Read a note from your team.', 'Your team left it open for you.'],
];
/** The one thing to begin with. Worked out from the app's own rows, never by AI; anything unknown keeps the app's words. */
export function pickOf(slug: string, say: string, rows: [string, string][]): Begin {
  const why = LOOK[slug]!.soon!.why;
  if (slug === 'zorix') for (const [is, text, because] of ZORIX_FIRST) {
    const row = rows.find((r) => is.test(r[1])); if (!row) continue;
    return { text: row[1].replace(is, text), about: `“${row[0]}”`, why: rows.length > 1 ? `${because} That’s why I’d begin here. ${say.replace(/^Waiting for you in Zorix: (.+)\.$/, 'In all, $1 are waiting.')}` : because };
  }
  return { text: say, why };
}
