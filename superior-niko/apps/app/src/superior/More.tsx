// Under an app's answer: what to do next when there is nothing there yet, and today's card from Astro.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { api } from '@niko/ui';
import { LOOK, type AppAsk, type AppMore } from '@niko/shared';
import type { App } from './Frame';

export interface Drawn { say: string; rows: [string, string][]; more?: AppMore }
const FAN = 7, MID = (FAN - 1) / 2;

/** Face-down cards. The tap is the person's own choice: nothing is drawn before it, and Astro seals its deck before it is told the place. */
function Fan({ slug, onDrawn }: { slug: string; onDrawn: (d: Drawn) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const draw = async (i: number) => {
    setPicked(i); setErr('');
    try { onDrawn(await api<Drawn>(`/superior/apps/${slug}/draw`, { body: { spot: (i + Math.random()) / FAN } })); } catch (e) { setErr((e as Error).message); setPicked(null); }
  };
  return (
    <section className="sn-draw" aria-label="Draw today’s card">
      <p className="sn-m">Take a breath, then pick one.</p>
      <div className={'sn-fan' + (picked === null ? '' : ' sn-picked')}>
        {Array.from({ length: FAN }, (_, i) => <button key={i} type="button" className={'sn-back' + (picked === i ? ' sn-mine' : '')} style={{ '--at': i / (FAN - 1), '--tilt': i - MID, '--drop': (i - MID) ** 2, '--i': i } as CSSProperties} disabled={picked !== null} aria-label={`Face-down card ${i + 1} of ${FAN}`} onClick={() => void draw(i)}><Star /></button>)}
      </div>
      {picked !== null && <p className="sn-sr" role="status">Turning it over…</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <p className="sn-m sn-s">One card a day. It’s kept in your Astro journal.</p>
    </section>
  );
}
const Star = () => <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3c1.6 10.6 6.4 15.4 17 17-10.6 1.6-15.4 6.4-17 17-1.6-10.6-6.4-15.4-17-17 10.6-1.6 15.4-6.4 17-17z" /></svg>;

/** The picture of today's card. It waits face down until the picture is here, and is left out if it can't be had: the words name the card. */
function Face({ card }: { card: NonNullable<AppMore['card']> }) {
  const [is, setIs] = useState<'' | 'sn-turn' | 'bad'>('');
  return is === 'bad' ? null : <div className={'sn-flip ' + is}><img src={`/api/superior/card/${card.deck}-${card.id}${card.reversed ? '-r' : ''}.jpg`} width={480} height={744} alt="" onLoad={() => setIs('sn-turn')} onError={() => setIs('bad')} /><span className="sn-back" aria-hidden="true"><Star /></span></div>;
}

/** Asked once, the first time an app sends back something the AI wasn't given. Yes answers the same question again, with the AI. */
export function MayAi({ ask, again }: { ask: AppAsk; again: () => Promise<void> }) {
  const [is, setIs] = useState<'' | 'busy' | 'no'>('');
  const [err, setErr] = useState('');
  const name = LOOK[ask.slug]?.name ?? 'your apps';
  const say = async (yes: boolean) => {
    setIs('busy'); setErr('');
    try {
      if (yes || !ask.private) await api('/me', { method: 'PATCH', body: { permissions: { appsToAi: yes } } });
      if (ask.private) await api(`/superior/apps/${ask.slug}/key`, { method: 'PUT', body: { privateAi: yes } });
      if (yes) await again(); else setIs('no');
    } catch (e) { setErr((e as Error).message); setIs(''); }
  };
  if (is === 'no') return <p className="sn-m sn-s" role="status">All right. I’ll keep showing you, and my AI won’t read it. You can change this on {ask.private ? `${name}’s page` : 'the Connections page'}.</p>;
  return (
    <section className="sn-card" aria-label="May my AI read this?">
      <b className="sn-chh">May my AI read this?</b>
      <p className="sn-m sn-s">{ask.private ? `It’s private, so it hasn’t. If you say yes, I can explain private things from ${name} and join them up with your other apps.` : 'It hasn’t yet. If you say yes, I can explain what your apps send back and join them up. I’ll still ask before anything private.'}</p>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="sn-row"><button className="sn-b sn-p" disabled={is === 'busy'} onClick={() => void say(true)}>{is === 'busy' ? 'One moment…' : 'Yes'}</button><button className="sn-b" disabled={is === 'busy'} onClick={() => void say(false)}>No, just show me</button></div>
    </section>
  );
}

/** `said`: the answer, set beside the card. `back`: the way back to the page underneath, on a phone. */
export function More({ m, app, said, back, onDrawn }: { m: AppMore; app: App | undefined; said: ReactNode; back: ReactNode; onDrawn: (d: Drawn) => void }) {
  if (!app) return m.card ? said : null;
  const to = (key: string) => new URL(app.screens.find((s) => s.key === key)?.path ?? '/', app.url).href;
  const link = (key: string, label: string, first = false) => <a className={'sn-b' + (first ? ' sn-p' : '')} href={to(key)} target="_blank" rel="noopener noreferrer">{label}</a>;
  if (m.next === 'draw') return <Fan slug={m.slug} onDrawn={onDrawn} />;
  if (m.card) return (
    <>
      <div className="sn-drawn"><Face card={m.card} />{said}</div>
      <div className="sn-row">{link('today', `Read it in ${app.name}`)}{back}</div>
    </>
  );
  const label = m.next && LOOK[m.slug]?.next?.[m.next];
  return label ? <div className="sn-row">{link(m.next!, label, true)}</div> : null;
}
