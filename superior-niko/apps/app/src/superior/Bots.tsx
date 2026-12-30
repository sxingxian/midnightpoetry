// The person's Zorix bots at work, and linking an app, both without leaving Niko. Each is a page of the app's own in a frame:
// the app lets only this address show it, and this app lets only those apps in (the policy in apps/api/src/index.ts). What is
// drawn there never reaches Niko or its AI; the two only pass the few messages below, each checked for where it is from.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@niko/ui';
import { LINK } from '@niko/shared';
import { useShared } from './Frame';

const ZORIX = new URL(LINK.zorix!).origin;
type Told = { zorix?: 'ready' | 'pass' | 'code'; niko?: 'ready' | 'size' | 'code'; code?: unknown; height?: unknown };
/** An app's page in a frame, and what it says. Anything from another window or address is not heard. */
function useFrame(from: string, on: (m: Told, say: (what: object) => void) => void) {
  const frame = useRef<HTMLIFrameElement>(null), heard = useRef(on); heard.current = on;
  const say = useCallback((what: object) => frame.current?.contentWindow?.postMessage(what, from), [from]);
  useEffect(() => {
    const f = (e: MessageEvent) => { if (e.origin === from && e.source && e.source === frame.current?.contentWindow) heard.current((e.data ?? {}) as Told, say); };
    window.addEventListener('message', f);
    return () => window.removeEventListener('message', f);
  }, [from, say]);
  return { frame, say };
}

type Picture = 'map' | 'office';
const KEPT = 'sn-bots-view';
const kept = (): Picture => { try { return localStorage.getItem(KEPT) === 'office' ? 'office' : 'map'; } catch { return 'map'; } };

export function Bots() {
  const { apps, ready } = useShared(), [q] = useSearchParams(), { key } = useLocation(), nav = useNavigate();
  const linked = apps.some((a) => a.slug === 'zorix' && a.on && a.reads?.linked);
  const asked = q.get('view'), follow = q.get('follow') ?? undefined, view: Picture = asked === 'map' || asked === 'office' ? asked : kept();
  const [err, setErr] = useState(''), [open, setOpen] = useState(false);
  const show = useRef({ show: view, bot: follow }); show.current = { show: view, bot: follow };
  const { frame, say } = useFrame(ZORIX, (m, tell) => {
    if (m.zorix !== 'ready' && m.zorix !== 'pass') return;
    void api<{ pass: string }>('/superior/bots/live', { method: 'POST' }).then((r) => { setErr(''); setOpen(true); tell({ pass: r.pass, ...show.current }); }, (e) => setErr((e as Error).message));
  });
  // Asked for the other picture, or for a bot: the frame stays, and only turns to it.
  useEffect(() => { try { localStorage.setItem(KEPT, view); } catch { /* private mode */ } if (open) say({ show: view, bot: follow }); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (ready && !linked) return <div className="sn-livebox sn-liveno"><p>Link Zorix, and you can watch your bots work here.</p><Link className="sn-b sn-p" to="/apps/zorix">Link Zorix</Link></div>;
  return (
    <div className="sn-livebox" key="live">
      {linked && <iframe ref={frame} src={`${ZORIX}/live`} title="Your Zorix bots at work" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin" />}
      <div className="sn-lv" role="group" aria-label="What to show">{([['map', 'Bot map'], ['office', 'Office']] as [Picture, string][]).map(([k, t]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => nav(`/bots?view=${k}`, { replace: true })}>{t}</button>)}</div>
      {err && <div className="sn-livesay" role="alert"><p>{err}</p><Link className="sn-b" to="/apps/zorix">Open Zorix’s page</Link></div>}
    </div>
  );
}

/** How long an app's page may take before Niko says it didn't open. Zorix's page doesn't say when it is ready, so it isn't timed. */
const PATIENCE = 8000;
const centre = (d: HTMLElement | null) => d?.scrollIntoView({ block: 'center' });
/** Linking an app here: the person allows it on the app's own page, and the code comes back by itself. */
export function AppLink({ slug, name, label, first, onCode }: { slug: string; name: string; label: string; first: boolean; onCode: (code: string) => void }) {
  const [open, setOpen] = useState(false), [seen, setSeen] = useState(false), [late, setLate] = useState(false), [high, setHigh] = useState(350);
  const zorix = slug === 'zorix', page = LINK[slug]!;
  const { frame } = useFrame(new URL(page).origin, (m) => {
    const what = zorix ? m.zorix : m.niko;
    if (what === 'ready') setSeen(true);
    else if (what === 'size' && typeof m.height === 'number') setHigh(Math.min(560, Math.max(240, m.height)) || 350);
    else if (what === 'code' && typeof m.code === 'string' && /^[2-9A-Z]{8}$/.test(m.code)) { setOpen(false); onCode(m.code); }
  });
  useEffect(() => {
    if (!open || seen || zorix) return;
    const t = window.setTimeout(() => { setOpen(false); setLate(true); }, PATIENCE);
    return () => window.clearTimeout(t);
  }, [open, seen, zorix]);
  if (!open) return <>
    <div className="sn-row"><button className={first ? 'sn-b sn-p' : 'sn-b'} onClick={() => { setSeen(false); setLate(false); setOpen(true); }}>{label}</button></div>
    {late && <p className="err" role="alert">{name}’s page didn’t open here. Try again, or use a code instead, below.</p>}
  </>;
  return (
    <div className="sn-zlink" ref={centre}>
      <iframe ref={frame} src={page} style={{ height: high }} title={`${name} asks what Niko may do`} allow={zorix ? 'publickey-credentials-get' : undefined} referrerPolicy="no-referrer"
        // The other apps' pages open their own sign-in in a new tab; Zorix signs in where it is.
        sandbox={`allow-scripts allow-same-origin${zorix ? '' : ' allow-popups allow-popups-to-escape-sandbox'}`} />
      <button className="sn-b" onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}
