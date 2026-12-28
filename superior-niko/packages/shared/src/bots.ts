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
/** The part of the person's words that answers a bot's question, or null. Word for word: Niko never makes up what they want. */
export function ownWords(quote: unknown, said: string): string | null {
  const flat = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim(), q = flat(String(quote ?? '')).replace(/^["']+|["'.]+$/g, '');
  return q.length >= 3 && flat(said).toLowerCase().includes(q.toLowerCase()) ? q : null;
}
