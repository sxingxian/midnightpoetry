// An app opened inside Niko, as in a browser: its own web page, signed in as in a tab, under an address bar with Niko in it. Each app
// lets only this address show it, and this app shows only those in INSIDE (the policy in apps/api/src/index.ts). Niko
// can't see into the frame; the app only says which of its pages is open, or that a page of someone else's needs a tab of its own.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@niko/ui';
import { INSIDE, opensInside } from '@niko/shared';
import { Logo, useShared } from './Frame';
import { Mark } from './Mark';
import { Sphere } from './Beside';

/** What the apps may use while they are open here. The person is still asked, as in a tab of its own. */
const MAY = ['camera', 'microphone', 'geolocation', 'fullscreen', 'clipboard-read', 'clipboard-write', 'web-share', 'screen-wake-lock', 'publickey-credentials-get', 'publickey-credentials-create'].join('; ');
/** No top navigation: an app can never take Niko's own page somewhere else. */
const BOX = 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox';
const PATIENCE = 12_000;
const NOTHING = { back: false, forward: false, reload: false };

export function Inside() {
  const { slug = '' } = useParams(), [q] = useSearchParams();
  const { apps, ready, asking, ask, beside } = useShared();
  const a = apps.find((x) => x.slug === slug && x.on), base = a && opensInside(a) ? INSIDE[slug]! : '';
  const frame = useRef<HTMLIFrameElement>(null);
  const [there, setThere] = useState(false), [late, setLate] = useState(false), [away, setAway] = useState(''), [path, setPath] = useState(''), [can, setCan] = useState(NOTHING), [round, setRound] = useState(0);
  const at = a?.screens.find((s) => s.key === q.get('to'))?.path ?? '/', src = base ? new URL(at, base).href : '';
  useEffect(() => {
    if (!base) return;
    setThere(false); setLate(false); setAway(''); setPath(''); setCan(NOTHING);
    const on = (e: MessageEvent) => {
      if (e.origin !== base || !e.source || e.source !== frame.current?.contentWindow) return;
      const m = (e.data ?? {}) as { niko?: unknown; url?: unknown; path?: unknown; back?: unknown; forward?: unknown };
      if (m.niko === 'at' && typeof m.path === 'string' && m.path.startsWith('/')) { setThere(true); setPath(m.path.slice(0, 300)); setCan({ back: m.back === true, forward: m.forward === true, reload: true }); }
      else if (m.niko === 'open' && typeof m.url === 'string' && /^https:\/\//.test(m.url)) setAway(m.url);
    };
    window.addEventListener('message', on);
    const t = window.setTimeout(() => setLate(true), PATIENCE);
    return () => { window.removeEventListener('message', on); window.clearTimeout(t); };
  }, [base, src, round]);
  useEffect(() => { if (a && base) void api(`/superior/opened/${slug}`, { method: 'POST' }).catch(() => undefined); }, [slug, !a]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return ready ? <Navigate to="/apps" replace /> : null;
  if (!base) return <Navigate to={`/apps/${slug}`} replace />;
  const lost = late && !there, here = base + (path || at), say = (what: 'back' | 'forward' | 'reload') => frame.current?.contentWindow?.postMessage({ niko: what }, base);
  const key = (what: 'back' | 'forward' | 'reload', label: string, d: string) => <button className={`sn-ib sn-i${what}`} aria-label={label} disabled={!can[what]} onClick={() => say(what)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg></button>;
  return (
    <div className="sn-inside">
      <div className="sn-ibar">
        <Link className="sn-ib" to="/apps" aria-label={`Close ${a.name}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></Link>
        {key('back', 'Back', 'M15 5l-7 7 7 7')}{key('forward', 'Forward', 'M9 5l7 7-7 7')}
        <div className="sn-addr"><Logo app={a} /><span className="sn-url" title={here}><b>{new URL(base).hostname}</b>{path.replace(/[?#].*/, '').replace(/^\/$/, '')}</span>{key('reload', 'Reload', 'M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4')}</div>
        <a className="sn-ib" href={here} target="_blank" rel="noopener noreferrer" aria-label={`Open ${a.name} in its own tab`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg></a>
        {beside && <Sphere className="sn-mini" does={beside} particles={220} />}
        <button className="sn-orb" aria-label="Ask Niko" aria-expanded={asking} onClick={() => ask(!asking)}><Mark /></button>
      </div>
      <div className="sn-iapp">
        {!lost && <iframe key={`${slug}${round}`} ref={frame} src={src} title={a.name} allow={MAY.replace(/;/g, ` ${base};`) + ` ${base}`} sandbox={BOX} />}
        {!there && <div className="sn-iwait" role="status">{lost ? <>
          <p>{a.name} didn’t open here.</p>
          <div className="sn-row"><a className="sn-b sn-p" href={src} target="_blank" rel="noopener noreferrer">Open it in its own tab</a><button className="sn-b" onClick={() => setRound(round + 1)}>Try again</button></div>
        </> : <><Logo app={a} /><p>Opening {a.name}</p></>}</div>}
        {away && <div className="sn-livesay" role="status"><p>This part opens in its own tab, at {new URL(away).hostname}.</p><div className="sn-row"><a className="sn-b sn-p" href={away} target="_blank" rel="noopener noreferrer" onClick={() => setAway('')}>Continue</a><button className="sn-b" onClick={() => setAway('')}>Not now</button></div></div>}
      </div>
    </div>
  );
}
