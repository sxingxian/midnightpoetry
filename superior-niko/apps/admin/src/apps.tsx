// Admin · Apps (Superior Niko): the studio's live apps as last read, and hiding one here for everyone.
import { useCallback, useEffect, useState } from 'react';
import { api, Switch } from '@niko/ui';

type Row = { slug: string; name: string; kind: string; url: string; hidden: boolean };
type Reply = { at: string | null; error: string | null; apps: Row[] };
export function AppsAdmin({ guard }: { guard: (e: unknown) => void }) {
  const [d, setD] = useState<Reply | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (p: Promise<Reply>) => { setBusy(true); try { setD(await p); } catch (e) { guard(e); } finally { setBusy(false); } }, [guard]);
  useEffect(() => { void run(api<Reply>('/admin/apps')); }, [run]);
  return <>
    <header><h1>Apps</h1><p className="sub" style={{ fontSize: 15 }}>Read from the studio’s product list every few minutes. An app set Live in the studio admin appears for everyone; one you hide, unpublish or delete there disappears for everyone.</p></header>
    {d?.error && <p className="err" role="alert">The last check failed: {d.error}. {d.at ? 'People still see the last good list.' : 'There is no list yet, so people see no apps.'}</p>}
    <section className="g card" aria-label="Apps">
      <div className="card-head"><span className="k">{d ? `${d.apps.filter((a) => !a.hidden).length} shown` : 'Apps'}</span><button className="bt" disabled={busy} onClick={() => void run(api<Reply>('/admin/apps/sync', { method: 'POST' }))}>{busy ? 'Checking…' : 'Check now'}</button></div>
      <p className="sub small">{d?.at ? `Last read ${new Date(d.at).toLocaleString()}.` : 'Not read yet.'}</p>
      {d?.apps.map((a) => (
        <div key={a.slug} className="pay-row">
          <Switch on={!a.hidden} onChange={(v) => void run(api<Reply>(`/admin/apps/${a.slug}`, { method: 'PUT', body: { hidden: !v } }))} label={`Show ${a.name} to everyone`} disabled={busy} />
          <span className="pay-txt"><span>{a.name}</span><span className="sub small">{a.hidden ? 'Hidden from everyone here' : a.kind} · {new URL(a.url).hostname}</span></span>
        </div>
      ))}
    </section>
  </>;
}
