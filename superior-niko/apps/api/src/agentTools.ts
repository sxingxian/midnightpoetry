// The tools Niko's agent can use in a conversation. They read the same things the briefing already lists (mail,
// calendars, notes), open one item in full, look up a forecast, or ask a data source the person turned on. None of
// them sends, changes or deletes anything.
import type { Db } from '@niko/db';
import { PROVIDERS, type Brief, type DataAction, type HeldReply, type KnLearnedItem } from '@niko/shared';
import type { Env } from './env';
import { ToolProblem, type AgentTool } from './agent';
import { eventDetail, mailDetail, noteDetail } from './details';
import { forecastText, geocode, type Place } from './weather';
import { DataProblem, runAction, type SourceRow } from './datasources';

const str = (v: unknown, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const has = (hay: string, needle: string) => !!needle && hay.toLowerCase().includes(needle.toLowerCase());
/** The best match for a few words the brain gave: every word found beats some words found. */
function pick<T>(items: T[], words: unknown, text: (x: T) => string): T | undefined {
  const w = str(words, 120).toLowerCase().split(' ').filter((x) => x.length > 1);
  if (!w.length) return undefined;
  const score = (x: T) => w.filter((k) => has(text(x), k)).length;
  const best = items.map((x) => ({ x, n: score(x) })).filter((s) => s.n > 0).sort((a, b) => b.n - a.n)[0];
  return best?.x;
}
const DAY = 86_400_000;
/** A YYYY-MM-DD day in the person's time zone, as the UTC time it starts. */
const dayStart = (v: unknown, tz: number): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(v, 10));
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) + tz * 60_000 : null;
};
const local = (t: number, tz: number) => new Date(t - tz * 60_000);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayName = (t: number, tz: number) => { const d = local(t, tz); return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`; };
const clock = (t: number, tz: number) => local(t, tz).toISOString().slice(11, 16);

export interface ToolContext {
  env: Env; db: Db; userId: string; brief: Brief; tz: number;
  /** Open-Meteo, when it is on for this person. */
  weather?: { units: 'C' | 'F'; onPlace: (p: Place) => void };
  /** What the person told Niko to remember (their notes kept in Niko), searched by words. */
  memory?: { recall: (q: string) => Promise<KnLearnedItem[]> };
  /** Drafting replies: only to an email or chat in the briefing. Drafts are held for the person's OK, never sent. */
  drafts?: { onHeld: (h: HeldReply) => void };
  data?: { sources: { row: SourceRow; name: string; tag: string; actions: DataAction[] }[]; calls: number; onUsed: (r: { source: string; action: string; at: number; attribution: string; live: boolean }) => void };
}

export function agentTools(x: ToolContext): AgentTool[] {
  const { env, db, userId, brief, tz } = x;
  const today = dayName(Date.now(), tz);
  const tools: AgentTool[] = [];
  if (brief.events.length) tools.push({
    name: 'calendar_events',
    description: `Events on the user's calendars from one day to another (today is ${today}; up to 30 days ahead). Use it to see what's on or to find free time.`,
    parameters: { type: 'object', properties: { from: { type: 'string', description: 'First day, YYYY-MM-DD' }, to: { type: 'string', description: 'Last day, YYYY-MM-DD (the same as from for one day)' } }, required: ['from'] },
    label: () => 'Checking your calendar',
    run: async (a) => {
      const from = dayStart(a.from, tz);
      if (from == null) throw new ToolProblem('give the day as YYYY-MM-DD.');
      const to = (dayStart(a.to, tz) ?? from) + DAY;
      const list = brief.events.filter((e) => e.start < to && (e.end ?? e.start) >= from).slice(0, 40);
      if (!list.length) return `Nothing on the calendar from ${dayName(from, tz)} to ${dayName(to - DAY, tz)}.`;
      return list.map((e) => `- ${dayName(e.start, tz)} ${e.allDay ? 'all day' : `${clock(e.start, tz)}${e.end ? `–${clock(e.end, tz)}` : ''}`} ${e.title} (${e.source})`).join('\n');
    },
  });
  if (brief.events.length) tools.push({
    name: 'event_details',
    description: 'The full details of one calendar event: place, description and who is invited.',
    parameters: { type: 'object', properties: { title: { type: 'string', description: 'Words from the event title' } }, required: ['title'] },
    label: (a) => `Opening ${pick(brief.events, a.title, (e) => e.title)?.title ?? 'the event'}`,
    run: async (a) => {
      const e = pick(brief.events, a.title, (v) => v.title);
      if (!e) throw new ToolProblem('no event on the calendar matches that.');
      const d = await eventDetail(env, db, userId, e.provider, e.id, tz);
      return [`${d.title} · ${dayName(d.start, tz)} ${d.allDay ? 'all day' : clock(d.start, tz)}${d.end && !d.allDay ? `–${clock(d.end, tz)}` : ''}`, d.location && `Where: ${d.location}`, d.attendees?.length && `Invited: ${d.attendees.join(', ')}`, d.description].filter(Boolean).join('\n');
    },
  });
  if (brief.mail.length) tools.push({
    name: 'read_email',
    description: 'The full text of one email listed in DATA, found by its sender or subject.',
    parameters: { type: 'object', properties: { who_or_subject: { type: 'string', description: "The sender's name or words from the subject" } }, required: ['who_or_subject'] },
    label: (a) => { const m = pick(brief.mail, a.who_or_subject, (v) => `${v.from} ${v.subject}`); return m ? `Reading ${str(m.from, 40)}’s email` : 'Looking for that email'; },
    run: async (a) => {
      const m = pick(brief.mail, a.who_or_subject, (v) => `${v.from} ${v.subject}`);
      if (!m) throw new ToolProblem('no email in the list matches that.');
      const d = await mailDetail(env, db, userId, m.provider, m.id);
      return `From: ${d.from}\nTo: ${d.to}\nSubject: ${d.subject}${d.date ? `\nSent: ${dayName(d.date, tz)} ${clock(d.date, tz)}` : ''}\n\n${d.text}`;
    },
  });
  if (brief.notes.length) tools.push({
    name: 'read_note',
    description: 'The text of one note listed in DATA, found by its title.',
    parameters: { type: 'object', properties: { title: { type: 'string', description: 'Words from the note title' } }, required: ['title'] },
    label: (a) => `Reading ${pick(brief.notes, a.title, (n) => n.title)?.title ?? 'the note'}`,
    run: async (a) => {
      const n = pick(brief.notes, a.title, (v) => v.title);
      if (!n) throw new ToolProblem('no note in the list matches that.');
      const d = await noteDetail(env, db, userId, n.provider, n.id);
      return `${d.title}\n${d.blocks.map((b) => (b.kind === 'li' || b.kind === 'todo' ? `- ${b.text}` : b.text)).join('\n')}`;
    },
  });
  if (x.memory) {
    const recall = x.memory.recall;
    tools.push({
      name: 'recall_notes',
      description: 'Search what the user told you to remember: facts about them, the people in their life, plans and how they like answers. Use it when they ask what you remember, or when a note would change your answer.',
      parameters: { type: 'object', properties: { about: { type: 'string', description: 'A few words: a person, a place, a topic' } }, required: ['about'] },
      label: () => 'Checking what you told me',
      run: async (a) => {
        const items = (await recall(str(a.about, 120))).filter((n) => n.kind !== 'file-match');
        return items.length ? items.map((n) => `- ${n.said === n.means ? n.said : `${n.said}: ${n.means}`}`).join('\n') : 'Nothing noted about that.';
      },
    });
  }
  if (x.weather) {
    const wx = x.weather;
    tools.push({
      name: 'weather',
      description: 'The forecast for a place: now, the next hours and the next days.',
      parameters: { type: 'object', properties: { place: { type: 'string', description: 'A city or place, with its country when known' } }, required: ['place'] },
      label: (a) => `Checking the weather in ${str(a.place, 40)}`,
      run: async (a) => {
        const place = await geocode(str(a.place, 80));
        if (!place) throw new ToolProblem('no place by that name was found; ask the user which place they mean.');
        wx.onPlace(place);
        return `Forecast for ${place.name}:\n${await forecastText(place, wx.units)}`;
      },
    });
  }
  if (x.data?.sources.length) {
    const ds = x.data;
    tools.push({
      name: 'data_source',
      description: 'Ask one of the data sources listed in DATA SOURCES. Give its tag, the action id and the values that action takes.',
      parameters: { type: 'object', properties: { source: { type: 'string', enum: ds.sources.map((s) => s.tag) }, action: { type: 'string' }, values: { type: 'object', additionalProperties: { type: 'string' } } }, required: ['source', 'action'] },
      label: (a) => { const s = ds.sources.find((v) => v.tag === a.source); return s ? `Asking ${str(s.name, 40)}` : 'Asking a data source'; },
      run: async (a) => {
        const src = ds.sources.find((v) => v.tag === a.source), act = src?.actions.find((v) => v.id === a.action);
        if (!src || !act) throw new ToolProblem('that isn’t one of the data sources or actions listed.');
        try {
          const r = await runAction(env, db, userId, src.row, act, (a.values && typeof a.values === 'object' ? a.values : {}) as Record<string, unknown>, ds.calls);
          ds.onUsed({ source: r.source, action: act.name, at: r.at, attribution: r.attribution, live: act.live });
          return `From ${src.name} · ${act.name}, fetched ${Math.max(0, Math.round((Date.now() - r.at) / 1000))} seconds ago:\n${r.text}`;
        } catch (e) { if (e instanceof DataProblem) throw new ToolProblem(e.message); throw e; }
      },
    });
  }
  const sendable = brief.mail.filter((m) => PROVIDERS.find((p) => p.id === m.provider)?.can.send);
  if (x.drafts && (sendable.length || brief.chats.length)) {
    const onHeld = x.drafts.onHeld;
    let held = 0;
    const target = (to: unknown) => {
      const m = pick(sendable, to, (v) => `${v.from} ${v.subject}`), ch = pick(brief.chats, to, (v) => v.title);
      return m ? { provider: m.provider, chatId: m.id, to: m.from, source: m.source } : ch ? { provider: ch.provider, chatId: ch.chatId, to: ch.title, source: ch.source } : null;
    };
    tools.push({
      name: 'draft_reply',
      description: 'Draft a reply to an email or chat listed in DATA. The draft is shown to the user to approve; it is never sent by you. Only for people already in DATA.',
      parameters: { type: 'object', properties: { to: { type: 'string', description: "The sender's name, the email's subject words, or the chat's name" }, text: { type: 'string', description: 'The whole message, ready to send, in the user’s voice' } }, required: ['to', 'text'] },
      label: (a) => `Drafting a reply to ${str(target(a.to)?.to ?? 'them', 40)}`,
      run: async (a) => {
        const t = target(a.to), body = String(a.text ?? '').trim().slice(0, 4000);
        if (!t) throw new ToolProblem('replies can only go to an email or chat in the list; ask the user to open it first.');
        if (!body) throw new ToolProblem('the draft is empty.');
        if (++held > 2) throw new ToolProblem('two drafts are already waiting for the user.');
        onHeld({ ...t, to: str(t.to, 80), body });
        return `The draft to ${t.to} is on the user's screen, waiting for their OK. Tell them it's ready in a few words; don't read the whole draft out, and don't say it was sent.`;
      },
    });
  }
  return tools;
}
