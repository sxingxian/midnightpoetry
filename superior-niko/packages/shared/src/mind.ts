// Which app a question is about, and what to ask it: worked out here by rules, with no AI, so it is instant, free and
// works while every AI is off. The rule is that every word must be understood. A question with a word left over goes to the
// AI, unless the question takes a name and the words left over are that name.
import { asksToday } from './ahead';
import { LOOK } from './look';

/** For each question on LOOK's list: how people ask it, and the other words that may be in it. */
export const HEAR: Record<string, Record<string, [RegExp, string]>> = {
  zorix: {
    waiting: [/\b(waiting|pending|approv\w*|needs? (me|my))\b/, 'waiting pending approv\\w* needs? ok yes answer reply'],
    today: [/\b(agents?|bots?|team)\b.*\b(do|did|done|doing|finish|finished|made|make|up)\b/, 'agents? bots? team done doing finish\\w* made make up today far'],
    posts: [/\bposts?\b.*\b(schedul\w*|next|go|goes|going|out)\b|\b(schedul\w*|next)\b.*\bposts?\b/, 'posts? schedul\\w* next go goes going out marketing'],
    desk: [/\b(my desk|goals?|mentor)\b/, 'desk goals? mentor say says said ask asked asking progress going doing waiting want wants'],
  },
  zephyr: {
    albums: [/\balbums?\b/, 'albums? photos? pictures? photo'],
    shared: [/\b(share|shared|sharing)\b.*\b(links?|albums?|photos?|galler\w*)\b|\blinks?\b.*\b(end|ends|ending|expire\w*|open)\b|\bwhat\b.*\bshar(ed|ing)\b/, 'share shared sharing links? albums? photos? galler\\w* end ends ending expire\\w* open opened'],
    ending: [/\blinks?\b.*\b(end|ends|ending|expire\w*)\b.*\bsoon\b|\b(ending|expiring) soon\b/, 'share shared links? albums? end ends ending expire\\w* expiring soon'],
    picks: [/\bguests?\b.*\b(pick|picks|picked|choose|chose|chosen|like|liked|favou?rite\w*|write|wrote|say|said)\b|\bpicked\b.*\bphotos?\b/, 'guests? pick picks picked choose chose chosen like liked favou?rite\\w* write wrote say said photos? pictures?'],
    people: [/\bhow many (photos?|pictures?)\b.*\b(of|with)\b|\bwho\b.*\bin my (photos?|pictures?)\b|\bpeople\b.*\bin my (photos?|pictures?)\b/, 'photos? pictures? people'],
    library: [/\bhow many (photos?|pictures?)\b(?!.*\b(of|with|in)\b)|\bphoto (storage|library)\b|\bhow full\b.*\b(zephyr|photos?|library)\b/, 'photos? pictures? storage library full left space'],
  },
  astro: {
    today: [/\b(card|cards|tarot)\b.*\btoday\b|\btoday'?s cards?\b|\bmy (daily |tarot )?card\b|\bdraw\b.*\bcard\b/, 'cards? tarot today daily draw today\'s pull mean means'],
    recent: [/\b(last|latest|recent|past)\b.*\b(readings?|cards?)\b|\bmy readings?\b|\bcards?\b.*\b(recently|lately)\b/, 'last latest recent past recently lately readings? cards? tarot few draw drew drawn'],
    journal: [/\bjournal\b|\b(notes?|noted|ask|asked|write|wrote)\b.*\b(cards?|tarot|readings?)\b/, 'journal notes? noted ask asked write wrote cards? tarot readings? last latest recent private say says entry entries'],
    born: [/\b(when|where) was i born\b|\bbirth (details|chart|time|date|place)\b|\blife (path|palace)\b|\b(expression|life path) number\b/, 'born birth details chart time date place life path palace expression number personal year'],
  },
  zotikos: {
    trips: [/\b(trips?|holidays?)\b/, 'trips? holidays? next coming upcoming planned plan going'],
    spent: [/^(?=.*\b(i|my|we|our|us|trips?|holidays?)\b).*\b(spend|spent|spending|cost|costs)\b/, 'spend spent spending cost costs trips? holidays? altogether total far'],
    owed: [/\b(owe|owes|owed|settle|settled)\b/, 'owe owes owed settle settled trips? holidays? money anyone whom left'],
    expenses: [/\bexpenses?\b|\breceipts?\b|\bwho paid for\b/, 'expenses? receipts? paid pay latest last list single trips? holidays? says? saying'],
    daily: [/\bdaily (spending|budget|expenses?)\b|^(?=.*\b(i|my)\b).*\b(spend|spent|spending|budget)\b.*\b(this month|daily)\b/, 'daily spend spent spending budget expenses? month far left everyday'],
  },
  zeno: {
    open: [/\bbills?\b/, 'bills? open split unpaid owe owes left waiting'],
    unpaid: [/\b(owes? me|unpaid|paid me|pay me)\b|\b(hasn'?t|haven'?t|didn'?t|not)\b.*\b(paid|pay)\b/, 'owe owes unpaid paid pay back not hasn\'?t haven\'?t didn\'?t bills? money anyone'],
    items: [/\bordered\b|\bdid\b.*\border\b|\bitems?\b.*\bbill\b|\bbill\b.*\bitems?\b|\bwhat was on\b.*\bbill\b/, 'order ordered items? bills? last latest everyone'],
  },
  zorion: {
    coming: [/\bmeet ?ups?\b/, 'meet-?ups? meet ups? next coming upcoming planned when'],
    who: [/\bwho\b.*\b(coming|going|replied|joining|come)\b/, 'coming going come replied joining meetups? hasn\'?t not'],
    votes: [/\bvot(e|es|ed|ing)\b.*\bmeet ?ups?\b|\bmeet ?ups?\b.*\bvot(e|es|ed|ing)\b/, 'votes? voted voting meetups? meet ups? date place winning going people everyone'],
    trip: [/\b(how (long|far)|trip|travel)\b.*\bmeet ?ups?\b|\bmeet ?ups?\b.*\b(how (long|far)|trip|travel)\b/, 'long far trip travel take takes meetups? meet ups? go everyone everybody people come time'],
  },
  morpho: {
    scheduled: [/\b(polls?|posts?)\b.*\b(schedul\w*|next|go|goes|going|out)\b(?!.*\bresults?\b)|\b(schedul\w*|next)\b.*\b(polls?|posts?)\b/, 'polls? posts? schedul\\w* next go goes going out'],
    results: [/\bpolls?\b.*\b(go|went|going|doing|results?|votes?|voted|win|won|winning)\b|\b(results?|votes?)\b.*\bpolls?\b/, 'polls? go went going doing results? votes? voted win won winning last latest'],
    channels: [/\bchannels?\b|\bposts?\b.*\bfailed?\b|\bfailed\b.*\bposts?\b/, 'channels? connected posts? fail failed go out send sent last latest'],
  },
  digibook: {
    reading: [/\bhow far\b.*\b(am i|along|book)\b|\b(what|which)\b.*\b(book|books|reading)\b|\bam i reading\b/, 'far along books? reading read through page'],
    notes: [/\bhighlight(s|ed)?\b|\bnotes?\b.*\bbooks?\b|\bbook notes?\b/, 'highlights? highlighted notes? noted books? last latest'],
  },
};
const COMMON = 'a an the my our your me i we you it its is are was were do does did have has had got get for of in on at to from with about by what what\'s whats which who who\'s whos when when\'s where how how\'s much many any all there there\'s this that these those right now please app yet still currently and am i\'m can could tell show give see check look know let hey hi niko ok okay so just';
/** Asking for a view, a plan or some writing: that takes an AI, even when an app holds the facts. */
const THINK = /\b(why|should|best|better|compare|explain|advice|advise|suggest|recommend|plan|write|draft|help|idea|ideas|because|if|unless|except|instead|than|worth)\b/;
/** Asking for something to be done, not looked up. */
const DO = /^(?:(?:can|could|will) you |i (?:want|need|would like|'d like) to |let me |let's |help me )*(?:add|make|create|start|scan|cancel|delete|remove|change|update|edit|send|share|post|book|order|buy|pay|set|move|remind|remember|note|write|record|log|open|end|stop)\b/;
const NEEDS_ME = /^(?:what(?:'?s| is| else is)? (?:waiting(?: for me)?|needs me|needs my (?:attention|ok))(?: (?:now|today|in my apps))?|(?:is )?(?:anything|something) (?:waiting|that needs me|needs me)(?: for me)?(?: today)?|what (?:should|do) i (?:need to )?do (?:first|next|now|today)|what needs doing)$/;
const wordsOf = (list: string) => new RegExp(`^(?:${list.trim().split(/\s+/).join('|')})$`);
const STOP = wordsOf(COMMON);

export interface Pick { slug: string; ask: string; name: string }
export interface Picked { asks: Pick[]; /** Every word was understood, so no AI is needed to know what is asked. */ sure: boolean; /** "What needs me?": what waits in each app, the most pressing first. */ needs?: true }
interface Found extends Pick { left: number; ok: boolean }

function one(raw: string, slugs: string[]): Found[] {
  const said = raw.replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}' -]+/gu, ' ').trim().split(/\s+/), low = said.map((w) => w.toLowerCase().replace(/^'+|'+$/g, '')), q = low.join(' ');
  const called = slugs.filter((s) => low.includes(LOOK[s]!.name.toLowerCase()));
  const all = (called.length ? called : slugs).flatMap((slug) => LOOK[slug]!.asks.flatMap((a): Found[] => {
    const h = HEAR[slug]?.[a.key];
    if (!h?.[0].test(q)) return [];
    const known = wordsOf(`${h[1]} ${LOOK[slug]!.name.toLowerCase()}`), left = low.flatMap((w, i) => (w && !STOP.test(w) && !known.test(w) ? [i] : []));
    // A name is said in one piece: from its first word to its last, small words in between included.
    const from = left[0] ?? 0, to = (left.at(-1) ?? -1) + 1, whole = low.slice(from, to).every((w, i) => left.includes(from + i) || STOP.test(w));
    return [{ slug, ask: a.key, name: a.name && whole ? said.slice(from, to).join(' ').replace(/'s$/i, '') : '', left: left.length, ok: !left.length || (!!a.name && whole && to - from <= 5) }];
  }));
  // In each app the question that leaves the fewest words over; then every app that understood it as well as the best did.
  const each = slugs.flatMap((s) => { const own = all.filter((x) => x.slug === s).sort((x, y) => Number(y.ok) - Number(x.ok) || x.left - y.left); return own.length ? [own[0]!] : []; });
  const good = each.filter((x) => x.ok), low1 = Math.min(...(good.length ? good : each).map((x) => x.left));
  return (good.length ? good : each).filter((x) => x.left === low1);
}
const most = 4, plain = (l: Found[]): Pick[] => [...new Map(l.map(({ slug, ask, name }) => [`${slug} ${ask} ${name}`, { slug, ask, name }])).values()].slice(0, most);

/** Which of these apps to ask, and what. Empty when the question isn't about any of them. */
const bare = (raw: string) => raw.toLowerCase().replace(/[’`]/g, "'").replace(/^\W*(?:(?:hey |hi )?niko\b|please\b|so\b|ok(?:ay)?\b)[\s,]*/, '').replace(/[?.!\s]+$/, '').replace(/ please$/, '');
/** "What needs me?", in the ways people say it. */
export const needsMe = (raw: string) => NEEDS_ME.test(bare(raw));
/** A question that takes judgement (what to do, what matters, whether something is wise, how it is all going) rather than a fact. */
export const wantsJudgement = (raw: string) => needsMe(raw) || asksToday(raw) || JUDGE.test(bare(raw));
const JUDGE = /\b(should (?:i|we)|shall we|worth (?:it|\w+ing)|what do you think|your (?:view|opinion|advice)|advi[cs]e|recommend|priorit\w*|focus on|matters?(?: most)?|most important|do first|first thing|what am i (?:missing|forgetting)|(?:falling |i feel |i'm (?:so |really )?)?behind (?:on|with)|overwhelmed|too much (?:to do|on)|stressed|on track|(?:my|the) (?:day|week) (?:look|going)|how(?:'?s| is) (?:my|the) (?:day|week)|ready (?:for|to)|good idea|let'?s (?:launch|ship|cancel|move|postpone|start|stop|drop)|(?:is|are) .{2,60} (?:a problem|realistic|too (?:late|soon|much)))\b/;
export function pickAsks(raw: string, slugs: string[]): Picked {
  const text = raw.slice(0, 400), q = bare(text);
  const mine = slugs.filter((s) => Object.hasOwn(LOOK, s));
  if (NEEDS_ME.test(q)) { const asks = mine.filter((s) => LOOK[s]!.soon).sort((a, b) => LOOK[a]!.soon!.rank - LOOK[b]!.soon!.rank).slice(0, most).map((slug) => ({ slug, ask: LOOK[slug]!.soon!.ask, name: '' })); return { asks, sure: asks.length > 0, needs: true }; }
  const whole = one(text, mine), thinks = THINK.test(q) || DO.test(q);
  if (whole.length && whole.every((x) => x.ok)) return { asks: plain(whole), sure: !thinks };
  // Two questions in one breath: each part must be understood by itself.
  const parts = text.split(/,|;|\?|\band\b|\balso\b|\bthen\b/i).map((p) => p.trim()).filter((p) => p.length > 2), got = parts.length > 1 && parts.length <= most ? parts.map((p) => one(p, mine)) : [];
  if (got.length && got.every((g) => g.length && g.every((x) => x.ok))) return { asks: plain(got.flat()), sure: !thinks };
  const some = got.flat().length ? got.flat() : whole;
  return { asks: plain(some), sure: false };
}

/** The linked apps come first. One that isn't linked is named only when none of those could be meant, so the person can link it. */
export function pickLinked(raw: string, linked: string[], on: string[]): Picked {
  const p = pickAsks(raw, linked);
  if (p.asks.length) return p;
  const other = pickAsks(raw, on.filter((s) => !linked.includes(s)));
  return other.sure && !other.needs ? other : { asks: [], sure: false };
}

/** The same for the person's family, home and shifts, as the tag that asks for it. Looking only: a change always goes the long way round. */
export function pickHome(raw: string, has: { zia: boolean; irori: boolean; zyra: boolean }, today: Date): string | null {
  const q = bare(raw);
  if (has.irori) {
    if (/^(?:which|what|are (?:any|the)|is any) lights?(?: are| is)?(?: still)?(?: left)? on(?: (?:at home|now|right now|downstairs|upstairs))?$/.test(q) || /^how (?:warm|cold|hot) is (?:it|the house|home)(?: (?:at home|inside|in the house|now))*$/.test(q)) return '[[irori:rooms]]';
    if (/^(?:is|are) (?:the |my |our |all the |all )?(?:(?:front|back|side) )?(?:doors?|house|home|gate|garage)(?: door)? (?:all )?(?:locked|shut|closed|open)$/.test(q)) return '[[irori:doors]]';
    const list = /^what(?:'?s| is) on (?:the|my|our) ([a-z ]{2,30}?) list$/.exec(q);
    if (list) return `[[irori:list=${list[1]}]]`;
  }
  if (has.zia) {
    if (/^(?:who(?:'?s| is)(?: at)? home|where(?:'?s| is) every(?:one|body)|is every(?:one|body) home)(?: (?:now|yet))?$/.test(q)) return '[[zia:where=everyone]]';
    const at = /^is ([\p{L}'-]{2,20}) (?:at home|home|back|out|on (?:the|his|her|their) way)(?: (?:now|yet))?$/u.exec(q);
    if (at && !/^(?:it|he|she|they|that|this|there|any|anyone|dinner)$/.test(at[1]!)) return `[[zia:where=${at[1]}]]`;
  }
  if (has.zyra) {
    const m = /^(?:when (?:am i|do i) work(?:ing)?|am i working|do i (?:work|have (?:a |any )?shifts?)|(?:what are |what'?s |when are )?my shifts?)(?: (?:on |for )?(today|tomorrow|this week|next week|this weekend|(?:next )?(?:mon|tues|wednes|thurs|fri|satur|sun)day))?$/.exec(q);
    if (m) {
      const DAY = 86_400_000, iso = (plus: number) => new Date(today.getTime() + plus * DAY).toISOString().slice(0, 10), wd = (today.getUTCDay() + 6) % 7, w = m[1] ?? 'this week';
      const i = ['mon', 'tues', 'wednes', 'thurs', 'fri', 'satur', 'sun'].findIndex((d) => w.endsWith(`${d}day`)), to = i < 0 ? 0 : (i - wd + 7) % 7 + (w.startsWith('next ') && (i - wd + 7) % 7 < 7 - wd ? 7 : 0);
      const [a, b] = i >= 0 ? [to, to] : w === 'today' ? [0, 0] : w === 'tomorrow' ? [1, 1] : w === 'next week' ? [7 - wd, 13 - wd] : w === 'this weekend' ? [Math.max(0, 5 - wd), 6 - wd] : [0, m[1] ? 6 - wd : 6];
      return `[[zyra:${iso(a!)}|${iso(b!)}]]`;
    }
  }
  return null;
}
