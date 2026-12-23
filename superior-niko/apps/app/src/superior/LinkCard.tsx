// In Niko's own Account page: a code that lets Superior Niko read what this person's Niko learned. Hidden unless the
// server has linking switched on.
import { useEffect, useState } from 'react';
import { api, Icon } from '@niko/ui';

type State = { available: boolean; linked?: boolean; linkedAt?: string | null; lastReadAt?: string | null };
export function LinkCard() {
  const [s, setS] = useState<State | null>(null);
  const [code, setCode] = useState<{ code: string; minutes: number } | null>(null);
  const [err, setErr] = useState('');
  const load = () => api<State>('/me/link').then(setS).catch(() => undefined);
  useEffect(() => { void load(); }, []);
  if (!s?.available) return null;
  const make = async () => { setErr(''); try { setCode(await api('/me/link', { method: 'POST' })); await load(); } catch (e) { setErr((e as Error).message); } };
  const end = async () => { setErr(''); try { await api('/me/link', { method: 'DELETE' }); setCode(null); await load(); } catch (e) { setErr((e as Error).message); } };
  return (
    <section className="set-card" aria-label="Superior Niko">
      <span className="k">Superior Niko</span>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="row"><Icon name="plug" /><span className="txt"><b>{s.linked ? 'Linked' : 'Link to Superior Niko'}</b>
        <span className="hint">{s.linked ? `It can read what Niko learned about you, and nothing else.${s.lastReadAt ? ` Last read ${new Date(s.lastReadAt).toLocaleDateString()}.` : ''}` : 'Lets it read what Niko learned about you. It keeps only the notes you agree to there.'}</span></span>
        {s.linked ? <button type="button" className="sec" onClick={end}>End the link</button> : <button type="button" className="sec" onClick={make}>{code ? 'New code' : 'Get a code'}</button>}
      </div>
      {code && !s.linked && <p role="status"><b className="mono" style={{ fontSize: 24, letterSpacing: '.16em' }}>{code.code.slice(0, 4)} {code.code.slice(4)}</b><br /><span className="hint">Type this into Superior Niko, on its Mind page. It works once, for {code.minutes} minutes. Don’t share it with anyone.</span></p>}
    </section>
  );
}
