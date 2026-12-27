// Where each studio app really runs, and the screens a plain link can open there. The studio's product list only knows an
// app's public page. Checked against each app's own routes on 24 Dec 2026: when an app renames a screen, change it here.
// An app not listed opens at the address the studio gives.
export interface AppScreen { key: string; label: string; path: string }
const s = (key: string, label: string, path: string): AppScreen => ({ key, label, path });

const APPS: Record<string, { at: string; screens: AppScreen[] }> = {
  zotikos: { at: 'https://zotikosapp.midnightpoetry.studio', screens: [s('new-trip', 'New trip', '/trips/new'), s('receipt', 'Scan a receipt', '/read'), s('daily', 'Daily spending', '/daily'), s('new-expense', 'New daily expense', '/daily/expenses/new'), s('insights', 'Insights', '/insights')] },
  zeno: { at: 'https://zenoapp.midnightpoetry.studio', screens: [s('scan', 'Scan a bill', '/scan'), s('history', 'Past bills', '/history'), s('settings', 'Settings', '/settings')] },
  zyra: { at: 'https://zyraapp.midnightpoetry.studio', screens: [s('shifts', 'My shifts', '/shifts'), s('availability', 'Availability', '/availability'), s('inbox', 'Inbox', '/inbox'), s('chat', 'Chat', '/chat'), s('teams', 'Teams', '/teams')] },
  zorion: { at: 'https://zorionapp.midnightpoetry.studio', screens: [s('new', 'New meetup', '/new'), s('account', 'Account', '/account')] },
  morpho: { at: 'https://morphoapp.midnightpoetry.studio', screens: [s('compose', 'New poll or post', '/compose'), s('scheduled', 'Scheduled posts', '/dispatches'), s('channels', 'Channels', '/channels')] },
  digibook: { at: 'https://digibookapp.midnightpoetry.studio', screens: [s('add', 'Add books', '/upload'), s('settings', 'Settings', '/settings')] },
  astro: { at: 'https://astroapp.midnightpoetry.studio', screens: [s('today', 'Today', '/today'), s('ask', 'Ask', '/ask'), s('one-card', 'Draw one card', '/draw/one'), s('three-cards', 'Draw three cards', '/draw/three'), s('chart', 'Chart', '/chart'), s('numbers', 'Numbers', '/numbers'), s('journal', 'Journal', '/journal')] },
  zephyr: { at: 'https://zephyrapp.midnightpoetry.studio', screens: [s('albums', 'Albums', '/albums'), s('favourites', 'Favourites', '/favourites'), s('people', 'People', '/people'), s('shared', 'Shared galleries', '/shared'), s('clean-up', 'Clean up', '/cleanup')] },
  zorix: { at: 'https://zorixapp.midnightpoetry.studio', screens: [s('channels', 'Channels and posts', '/channels'), s('line', 'Marketing line', '/line'), s('publishing', 'Publishing', '/publishing'), s('engineering', 'Engineering', '/engineering'), s('talk', 'Team talk', '/talk'), s('desk', 'My desk', '/desk'), s('chief', 'Chief of Staff', '/chief'), s('reports', 'Weekly report', '/reports')] },
  zora: { at: 'https://zoraapp.midnightpoetry.studio', screens: [] },
  zia: { at: 'https://ziaapp.midnightpoetry.studio', screens: [] },
  niko: { at: 'https://nikoapp.midnightpoetry.studio', screens: [] },
};

/** The app's own address and screens. Only for the studio's own sites, so another product with the same short name keeps its address. */
export function placeOf(slug: string, url: string): { url: string; screens: AppScreen[] } {
  const a = Object.hasOwn(APPS, slug) && new URL(url).hostname.endsWith('.midnightpoetry.studio') ? APPS[slug]! : null;
  return a ? { url: `${a.at}/`, screens: a.screens } : { url, screens: [] };
}
