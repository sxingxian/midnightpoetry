// A change prepared in another app: what it is now, what it would be, and what else happens. Only a tap here does it.
import { useState } from 'react';
import { api } from '@niko/ui';
import { Rows } from './Frame';
import type { AppAsk, AppChange, AppMore, AppWhen } from '@niko/shared';

/** What Niko shows under an answer: rows from an app, a prepared change, or the way back from one just made. */
export interface Found { for: string; rows: [string, string][]; change?: AppChange; back?: string | null; more?: AppMore; ask?: AppAsk }
type Show = (say: string, more?: Pick<Found, 'change' | 'back'>) => void;

const When = ({ w, name, to }: { w: AppWhen; name: string; to?: boolean }) => <div className={to ? 'sn-to' : ''}><small>{name}</small><b>{w.day}</b><span>{w.date}</span><strong>{w.time}</strong></div>;

export function ChangeCard({ f, show }: { f: Found; show: Show }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [gone, setGone] = useState(false);
  const c = f.change;
  const next = async (token: string) => { setBusy(true); setErr(''); try { const r = await api<{ say: string; change?: AppChange }>('/superior/change/next', { body: { token } }); show(r.say, { change: r.change }); } catch (e) { setErr((e as Error).message); setBusy(false); } };
  // A card is good for one try. Whatever came back, the next one is made from what the app says then.
  const run = async (token: string) => { setBusy(true); setErr(''); try { const r = await api<{ say: string; back: string | null }>('/superior/change/run', { body: { token } }); show(r.say, { back: r.back }); } catch (e) { setErr((e as Error).message); setGone(true); } };
  const problem = err && <p className="err" role="alert">{err}</p>;
  if (f.back) return <div className="sn-card"><p className="sn-m">Changed your mind? Moving it back is a new change, with its own card.</p>{problem}<div className="sn-row"><button className="sn-b" disabled={busy} onClick={() => void next(f.back!)}>Move it back</button></div></div>;
  if (!c) return null;
  if (c.kind === 'pick') return <div className="sn-card sn-picks">{c.options.map((o) => <button key={o.token} disabled={busy} onClick={() => void next(o.token)}><b>{o.title}</b><small>{o.about}</small></button>)}{problem}</div>;
  return (
    <section className="sn-card" aria-label={c.title}>
      <b className="sn-chh">{c.title}</b><p className="sn-m sn-s">{c.about}</p>
      {c.facts && <Rows items={c.facts} />}
      {c.after && <div className="sn-chg">{c.now && <><When w={c.now} name="Now" /><i aria-hidden="true">→</i></>}<When w={c.after} name={c.now ? 'After' : 'New'} to /></div>}
      <ul className="sn-notes">{c.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      {problem}
      {!gone && <>
        <div className="sn-row"><button className="sn-b sn-p" disabled={busy} onClick={() => void run(c.token)}>{busy ? 'One moment…' : c.button}</button><button className="sn-b" disabled={busy} onClick={() => show('Left alone. Nothing was changed.')}>Leave it</button></div>
        <p className="sn-m sn-s">Nothing has changed yet. This card works once, for 10 minutes.</p>
      </>}
    </section>
  );
}
