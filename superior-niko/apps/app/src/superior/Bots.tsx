// The person's Zorix bots at work, and linking Zorix, both without leaving Niko. Each is a page of Zorix's own in a frame:
// Zorix lets only this address show them, and this app lets only Zorix in (the policy in apps/api/src/index.ts). What is
// drawn there never reaches Niko or its AI; the two only pass the few messages below, each checked for where it is from.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@niko/ui';
import { LOOK } from '@niko/shared';
import { useShared } from './Frame';

const ZORIX = new URL(LOOK.zorix!.api).origin;
type Told = { zorix?: 'ready' | 'pass' | 'code'; code?: unknown };
/** Zorix's page in a frame, and what it says. Anything from another window or address is not heard. */
function useZorix(on: (m: Told, say: (what: object) => void) => void) {
  const frame = useRef<HTMLIFrameElement>(null), heard = useRef(on); heard.current = on;
  const say = useCallback((what: object) => frame.current?.contentWindow?.postMessage(what, ZORIX), []);
  useEffect(() => {
    const f = (e: MessageEvent) => { if (e.origin === ZORIX && e.source && e.source === frame.current?.contentWindow) heard.current((e.data ?? {}) as Told, say); };
    window.addEventListener('message', f);
    return () => window.removeEventListener('message', f);
  }, [say]);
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
  const { frame, say } = useZorix((m, tell) => {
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

/** Linking Zorix here: the person allows it on Zorix's own page, with their passkey, and the code comes back by itself. */
export function ZorixLink({ label, first, onCode }: { label: string; first: boolean; onCode: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const { frame } = useZorix((m) => { if (m.zorix === 'code' && typeof m.code === 'string' && /^[2-9A-Z]{8}$/.test(m.code)) { setOpen(false); onCode(m.code); } });
  if (!open) return <div className="sn-row"><button className={first ? 'sn-b sn-p' : 'sn-b'} onClick={() => setOpen(true)}>{label}</button></div>;
  return (
    <div className="sn-zlink" ref={(d) => d?.scrollIntoView({ block: 'center' })}>
      <iframe ref={frame} src={`${ZORIX}/link`} title="Zorix asks what Niko may do" allow="publickey-credentials-get" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin" />
      <button className="sn-b" onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}
