/**
 * Apps Superior Niko may look into, all in the same way: the person makes a code in the app and types it on that app's
 * page here; the app then answers the few questions below, in its own words, and nothing else (apps/api/src/look.ts).
 * Niko looks; the one thing it can add is today's card in Astro, from the card the person taps (`draw`). A new app needs
 * an entry here and the same three calls: POST exchange {code} -> {token}; POST ask {ask, name, tz} -> {say, rows, next?};
 * DELETE -> the link ends. `next` is a key of the app's own `next` list below, sent when the answer is "nothing yet".
 */
export interface LookAsk { key: string; label: string; note: string; /** When Niko should ask it. */ when: string; /** What the name in it is, if it takes one. */ name?: string }
export interface LookApp { name: string; api: string; /** The app's page where the code is made. It shows its Superior Niko section only when opened from here. */ open: string; /** Anything to know before opening it. */ tip?: string; example: string; asks: LookAsk[]; never: string[]; /** What to offer when there is nothing yet: a screen of the app (screens.ts; else its front page), or Astro's `draw`. */ next?: Record<string, string> }

export const LOOK: Record<string, LookApp> = {
  astro: {
    name: 'Astro', api: 'https://astroapp.midnightpoetry.studio/api/niko', open: '/account', example: 'What’s my card today?',
    asks: [
      { key: 'today', label: 'Today’s cards', note: 'Their names and three words', when: 'what card they drew today, what it means, or drawing today’s card (they then pick one on screen)' },
      { key: 'recent', label: 'Your latest readings', note: 'The day and the names of the cards', when: 'their last or recent readings or cards' },
    ],
    never: ['Your notes and your questions', 'Paid readings, and anything you marked private', 'Your birth details, chart and numbers'],
    next: { draw: 'Pick a card' },
  },
  zotikos: {
    name: 'Zotikos', api: 'https://zotikosapi.midnightpoetry.studio/v1/niko', open: '/account/privacy', example: 'Who owes me for the Japan trip?',
    asks: [
      { key: 'trips', label: 'Your trips', note: 'Their dates and what they have cost', when: 'which trips they have, are on, or have coming' },
      { key: 'spent', label: 'What a trip has cost', note: 'In all, your share, and by kind', when: 'how much a trip has cost, or how much they spent on one', name: 'the trip' },
      { key: 'owed', label: 'Who owes whom', note: 'What is left to settle on a trip', when: 'who owes whom, or what they owe or are owed, for a trip or travel', name: 'the trip' },
    ],
    never: ['Receipts, notes and single expenses', 'Payment details', 'Daily spending'],
    next: { 'new-trip': 'Start a trip', receipt: 'Scan the first receipt' },
  },
  zorion: {
    name: 'Zorion', api: 'https://zorionapp.midnightpoetry.studio/api/niko', open: '/account', example: 'Who is coming to pizza night?',
    asks: [
      { key: 'coming', label: 'Your meetups', note: 'When, where, and how many are going', when: 'which meetups they have coming, or when or where one is' },
      { key: 'who', label: 'Who is coming', note: 'Names only for meetups you host', when: 'who is coming to a meetup, or who hasn’t replied', name: 'the meetup' },
    ],
    never: ['Anyone’s starting point or trip time', 'Emails', 'Your meetup links'],
    next: { new: 'Plan a meetup' },
  },
  morpho: {
    name: 'Morpho', api: 'https://morphoapp.midnightpoetry.studio/v2/niko', open: '/settings/security', example: 'How did my last poll go?',
    asks: [
      { key: 'scheduled', label: 'What is scheduled', note: 'The titles and when they go out', when: 'which polls or posts are scheduled, or what goes out next' },
      { key: 'results', label: 'How a poll went', note: 'The votes for each choice', when: 'how a poll went or is going', name: 'the poll’s title or question' },
    ],
    never: ['Your channels’ names and keys', 'Who voted', 'Your API keys'],
    next: { compose: 'Make a poll' },
  },
  zeno: {
    name: 'Zeno', api: 'https://zenoapi.midnightpoetry.studio/v1/niko', open: '/settings/data', tip: 'On a computer, Zeno needs Plus. With a free account, do this on your phone.', example: 'Who hasn’t paid me yet?',
    asks: [
      { key: 'open', label: 'Your open bills', note: 'What is still to come, and what you owe', when: 'which split bills are still open, or what they owe or are owed for bills' },
      { key: 'unpaid', label: 'Who hasn’t paid', note: 'Each person, and what for', when: 'who hasn’t paid them back for a bill', name: 'the person or the bill’s place' },
    ],
    never: ['What was ordered', 'Payment details', 'Emails and usernames'],
  },
  digibook: {
    name: 'digibook', api: 'https://digibookapp.midnightpoetry.studio/api/niko', open: '/settings', example: 'How far am I in my book?',
    asks: [
      { key: 'reading', label: 'What you’re reading', note: 'The titles and how far you are', when: 'which book they are reading, or how far they are in one', name: 'the book' },
    ],
    never: ['The text of your books', 'Your highlights and notes', 'Where your files are kept'],
    next: { library: 'Choose a book' },
  },
};
