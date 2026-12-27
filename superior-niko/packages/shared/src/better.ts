// Which of the linked Nikos' settings Superior Niko uses: worked out by rules, for each setting on its own. The stronger one
// that works; as strong as each other, the one changed last; for what Niko may do, the stricter.
export const TAKEN = ['brain', 'think', 'voice', 'hear', 'image', 'map', 'weather', 'rules'] as const;
export type Taken = (typeof TAKEN)[number];
export const TAKEN_NAME: Record<Taken, string> = { brain: 'AI for everyday questions', think: 'AI for hard questions', voice: 'Voice', hear: 'Listening', image: 'Pictures', map: 'Maps', weather: 'Weather place', rules: 'What Niko may do' };
/** Where the setting is in what is kept for the account, and the list of services in it, if it has one. */
export const TAKEN_LIST: Partial<Record<Taken, string>> = { brain: 'brains', think: 'think', voice: 'voices', hear: 'hears', image: 'images', map: 'maps' };

/** How strong a chat model is, from its name: the makers name their sizes alike. An unknown one is taken to be in the middle. */
export function modelRank(model: string): number {
  const m = model.toLowerCase();
  if (/nano|lite|tiny|\b[1-9]b\b|-[1-9]b-/.test(m)) return 2;
  if (/haiku|mini|flash|small|fast|instant|\b[1-3]\db\b|-[1-3]\db/.test(m)) return 4;
  if (/opus|fable|mythos|ultra|\bpro\b|-pro\b|^o\d|gpt-[5-9]|reason|\bmax\b|large/.test(m)) return 8;
  return 6;
}
const FIRST: Record<string, number> = { 'workers-ai': 3, workers: 3, kokoro: 2, 'self-hosted': 3, 'self-hosted-ai': 5, osm: 1 };
/** How good a setting is, from the first service in it. Nothing chosen is 0. */
export function strength(g: Taken, first: string | undefined, model = ''): number {
  if (g === 'weather') return first ? 1 : 0;
  if (!first) return 0;
  if (first.includes(':')) return g === 'brain' || g === 'think' ? modelRank(model) : 6;
  return FIRST[first] ?? 1;
}
export interface Candidate { from: 'niko' | 'home'; strength: number; /** When it was last changed. */ at: number }
/** The one to use of those that work, and why. `start`: how good Superior Niko's own start is; it stays when neither Niko has the thing on. */
export function better<T extends Candidate>(all: T[], start: number): { best: T; why: string } | null {
  const [a, b] = [...all].sort((x, y) => y.strength - x.strength || y.at - x.at);
  if (!a || (!a.strength && start)) return null;
  const other = b && (b.from === 'home' ? 'the one at home' : 'the one in Niko');
  return { best: a, why: !b ? (a.from === 'home' ? 'Follows Niko at home' : 'Follows Niko') : a.strength > b.strength ? `Better than ${other}` : `As good as ${other}, and changed later` };
}
