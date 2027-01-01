// One step ahead on Home: what's happening, the one best next step with its reason, and what is waiting. The facts are
// looked up while the app is open and stay in this tab. The step is worked out here by fixed rules, unless Niko's AI
// noticed something by itself while the app was closed (switched on in Settings): that comes first.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@niko/ui';
import { lookAhead, movedEvent, type AheadFacts, type AheadGo } from '@niko/shared';

const EVERY = 5 * 60_000;
/** The facts, read again every few minutes and when the page is looked at again. `on`: without being asked; otherwise only
 *  when `load` is called, as the person starts to ask. */
export function useFacts(can: boolean, on: boolean) {
  const [facts, setFacts] = useState<AheadFacts | null>(null), [failed, setFailed] = useState(false), [moved, setMoved] = useState<{ key: string; text: string; until: number } | null>(null);
  const [now, setNow] = useState(Date.now), at = useRef(0), had = useRef<AheadFacts | null>(null), mine = useRef(0);
  const load = useCallback((older = 60_000) => {
    if (!can || document.visibilityState !== 'visible' || Date.now() - at.current < older) return;
    const run = ++mine.current; at.current = Date.now();
    void api<AheadFacts>(`/ahead?tz=${new Date().getTimezoneOffset()}`).then((f) => {
      if (run !== mine.current) return;
      // Opened from an alert: what it said moved is compared with the time it was at then.
      const at = new Map((f.moved ?? []).map((x) => [x.id, x.from])), was = had.current ?? (at.size ? { ...f, events: f.events.map((e) => ({ ...e, start: at.get(e.id) ?? e.start })) } : null);
      const m = was && movedEvent(was, f, Date.now());
      if (m) setMoved({ ...m, until: Date.now() + 10 * 60_000 });
      had.current = f; setFacts(f); setFailed(false); setNow(Date.now());
    }).catch(() => { at.current = 0; setFailed(true); });
  }, [can]);
  // Locked, signed out or nothing linked any more: nothing that was read stays.
  useEffect(() => { if (!can) { mine.current++; at.current = 0; had.current = null; setFacts(null); setMoved(null); } }, [can]);
  useEffect(() => {
    if (!on || !can) return;
    load();
    const seen = () => { setNow(Date.now()); load(); }, t = window.setInterval(() => load(EVERY), 60_000), tick = window.setInterval(() => setNow(Date.now()), 20_000);
    document.addEventListener('visibilitychange', seen);
    return () => { window.clearInterval(t); window.clearInterval(tick); document.removeEventListener('visibilitychange', seen); };
  }, [on, can, load]);
  // Facts older than this are not answered from.
  const fresh = useCallback(() => (Date.now() - at.current < 10 * 60_000 ? had.current : null), []);
  return { facts, ready: !can || !!facts || failed, fresh, load, now, moved: moved && moved.until > now ? moved : null };
}
export type Facts = ReturnType<typeof useFacts>;

/** Something waiting that isn't from the calendar or mail: a plan ending, a note offered, an app to link. */
export interface Waiting { key: string; icon: ReactNode; title: string; sub: string; /** Which one, said under the title when it is the next step. */ about?: string; /** Why Niko puts it here: a real reason, never where it came from. */ why: string; go: () => void; /** Said by one of the person's apps: read aloud only by a voice that may have it. */ own?: boolean }
export interface Step { key: string; text: string; about?: string; why: string; label: string; go: () => void; own: boolean }
/** Home's words: the rules' next step, or else the first thing waiting. */
export function stepsFor(f: Facts, later: ReadonlySet<string>, stories: boolean, waiting: Waiting[], act: (d: AheadGo) => void, greeting: string) {
  const a = f.facts && lookAhead(f.facts, f.now, later, stories), first = waiting.find((w) => !later.has(w.key));
  const x = f.facts?.noticed, saw = x && !later.has(x.key) ? x : undefined;
  const step: Step | null = saw ? { key: saw.key, text: saw.text, about: saw.draft && `You could write: “${saw.draft}”`, why: saw.why, label: saw.go.label, go: () => act(saw.go.do), own: saw.own } : a?.next ? { key: a.next.key, text: a.next.text, about: a.next.about, why: a.next.why, label: a.next.go.label, go: () => act(a.next!.go.do), own: a.next.own } : first ? { key: first.key, text: `${first.title}.`, about: first.about, why: first.why, label: 'Show me', go: first.go, own: !!first.own } : null;
  return { hi: f.moved?.text ?? (a && !/^Good (morning|afternoon|evening)\.$/.test(a.hi) ? a.hi : greeting), then: a?.then ?? [], own: !!a?.own, step, also: waiting.filter((w) => w.key !== step?.key).slice(0, 3) };
}

export function NextStep({ a, onLater }: { a: ReturnType<typeof stepsFor>; onLater: (key: string) => void }) {
  const [why, setWhy] = useState(''), s = a.step;
  // Not read out each time a minute passes; the heading is there to be read when wanted.
  return <div className="sn-next" aria-live="off">
    <h1>{a.hi}</h1>
    <div className="sn-card">
      <p className="sn-m sn-s">{s ? 'Do this next' : 'Nothing else needs you now'}</p>
      {s && <p className="sn-step">{s.text}</p>}
      {s?.about && <p className="sn-about">{s.about}</p>}
      {s && <><div className="sn-row"><button className="sn-b sn-p" onClick={() => { onLater(s.key); s.go(); }}>{s.label}</button><button className="sn-b" onClick={() => onLater(s.key)}>Later</button><button className="sn-b" aria-expanded={why === s.key} onClick={() => setWhy(why === s.key ? '' : s.key)}>Why?</button></div>
        {why === s.key && <p className="sn-m sn-why">{s.why}</p>}</>}
    </div>
    {a.then.length > 0 && <ul className="sn-then" aria-label="What’s coming">{a.then.map((x, i) => <li key={i}><b>{x.at}</b><span>{x.title}<small>{x.sub}</small></span></li>)}</ul>}
    {a.also.length > 0 && <><p className="sn-m sn-s">Also waiting</p><div className="sn-also">{a.also.map((w) => <button key={w.key} onClick={w.go}>{w.icon}<span>{w.title}<small>{w.sub}</small></span></button>)}</div></>}
  </div>;
}
