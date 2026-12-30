/** Work for the person's Zorix bots, from their own words (apps/api/src/bots.ts gives it and follows it). */
const OF = String.raw`(?:(?:the|my|our|zorix(?:['’]s)?)\s+){0,3}`, BOTS = `${OF}(?:bots?|agents|bot teams?|zorix)`;
const CLEAR = new RegExp(String.raw`^(?:(?:hey|hi|ok|okay|superior|niko|please|can you|could you|would you|will you|i want you to|i['’]?d like you to)[\s,:!.]+)*(?:(?:ask|get|tell|have|let)\s+${BOTS}\s*(?:to|for|about)|(?:have|let)\s+${OF}(?:bots?|agents|bot teams?))\s+(\S[\s\S]{7,})$`, 'i');
const MENTION = new RegExp(String.raw`\b${BOTS}\b`, 'i');
/** A question about them, or something only the conversation so far explains. */
const NOT_ALONE = /^(?:(?:an?|the|any)\s+)?(?:updates?|status|news|progress|what|which|who|when|where|why|how|if|whether)\b|\b(?:it|that|this|those|these|them|the same|above|again)\b/i;

/** `clear`: the message is a task for the bots by itself. `maybe`: it names them, so the AI may decide. Only the person's own
 *  message is looked at, so nothing an email or a page says can start work. */
export function forBots(message: string): 'clear' | 'maybe' | null {
  const text = message.trim(), said = CLEAR.exec(text)?.[1];
  return said && !NOT_ALONE.test(said) ? 'clear' : MENTION.test(text) ? 'maybe' : null;
}
/** "Show me the office", "switch to the bot map", "follow the copywriter": how to watch their bots work, on Bots. `follow`: a bot by
 *  its name or job, which only Zorix can match. `here`: that page is open, so a bare "office" or "follow Mia" means it too. */
export interface BotView { view?: 'map' | 'office'; follow?: string }
export function botView(message: string, here = false): BotView | null {
  const p = message.trim().toLowerCase().replace(/[’]/g, "'").replace(/^(?:(?:hey|hi|ok|okay|superior|niko|please|can you|could you|now)[\s,]+)+/, '').replace(/[\s,]*(?:please|now|again|for me)?[\s.!?]*$/, '');
  const see = String.raw`(?:show(?: me)?|open|see|watch|let me (?:see|watch)|(?:switch|change|go|take me|bring me)(?: back)? to|bring up|pull up)`, whose = String.raw`(?:(?:the|my|our|zorix(?:'s)?|bots?'?|3d)\s+)*`;
  const m = new RegExp(`^(${see}\\s+)?(${whose})(bot map|map|office(?: view)?)(?: (?:of|in|from) zorix)?$`).exec(p);
  // A bare "map" is the street map, and "office" may be a place: they need the page open, or a word that says whose.
  if (m && (here || m[3] === 'bot map' || /zorix|bot|3d/.test(p) || (m[1] && m[3]!.startsWith('office')))) return { view: m[3]!.endsWith('map') ? 'map' : 'office' };
  if (new RegExp(`^${see}\\s+(?:(?:the|my|our|all|zorix(?:'s)?)\\s+)*(?:bots?|agents|bot teams?)(?: (?:at work|work(?:ing)?|live))?$`).test(p)) return {};
  // "Show me the weather" or "where is the bus" stay what they are, also on that page: those need the bots' place named.
  const f = new RegExp(String.raw`^(follow|zoom in on|zoom to|show(?: me)?|find|where(?: is|'s))\s+(?:the\s+|my\s+)?([\p{L}][\p{L}\d &'-]{1,39}?)(?:\s+bot)?(\s+in(?: the)? (?:office|zorix)| on the (?:bot )?map)?$`, 'u').exec(p);
  return f && (f[3] || (here && /^(?:follow|zoom)/.test(f[1]!))) ? { ...(f[3] ? { view: /map$/.test(f[3]) ? 'map' as const : 'office' as const } : {}), follow: f[2]! } : null;
}
/** The part of the person's words that answers a bot's question, or null. Word for word: Niko never makes up what they want. */
export function ownWords(quote: unknown, said: string): string | null {
  const flat = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim(), q = flat(String(quote ?? '')).replace(/^["']+|["'.]+$/g, '');
  return q.length >= 3 && flat(said).toLowerCase().includes(q.toLowerCase()) ? q : null;
}
