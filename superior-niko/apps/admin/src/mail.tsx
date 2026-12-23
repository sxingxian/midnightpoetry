// Admin portal › Email, as the email mockup's Admin board draws it: the Niko mail domains (Cloudflare Email Routing),
// defaults for everyone, each person's address and counts today, and names nobody can take.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, Switch } from '@niko/ui';
import { MAIL_SENDS_STEPS } from '@niko/shared';

interface Person { id: string; name: string; address: string | null; on: boolean; sendsADay: number; ownLimit: boolean; sentToday: number; receivedToday: number }
interface Sending { resend: { ready: boolean; daily: number; reserve: number; today: number }; brevo: { ready: boolean; daily: number; today: number } }
interface St { sending: Sending; settings: { domains: Record<string, boolean>; keepMax: 30 | 90; maxMB: 10 | 25; reserved: string[] }; domains: string[]; builtInReserved: string[]; defaultOn: boolean; people: Person[] }

export function MailAdmin({ guard }: { guard: (e: unknown) => void }) {
  const [st, setSt] = useState<St | null>(null);
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [brevo, setBrevo] = useState('');
  const load = useCallback(() => api<St>('/admin/email').then(setSt).catch(guard), [guard]);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, done = '') => { setBusy(true); setOk(''); try { await fn(); await load(); if (done) setOk(done); } catch (e) { guard(e); } finally { setBusy(false); } };
  const patch = (body: Record<string, unknown>) => run(() => api('/admin/email', { method: 'PATCH', body }), 'Saved.');
  const person = (p: Person, body: Record<string, unknown>) => run(() => api(`/admin/email/people/${p.id}`, { method: 'PUT', body }), 'Saved.');
  const reserve = (e: FormEvent) => { e.preventDefault(); if (!st || !name.trim()) return; void run(async () => { await api('/admin/email', { method: 'PATCH', body: { reserved: [...st.settings.reserved, name.trim().toLowerCase()] } }); setName(''); }, 'Saved.'); };
  if (!st) return <header><h1>Email</h1><p className="sub">Loading…</p></header>;
  const s = st.settings;
  return <>
    <header><h1>Email</h1><p className="sub" style={{ fontSize: 15 }}>Give each person’s Niko its own address. Receiving is free and has no limit. Sending is shared with sign-in and invite mail, so it has limits.</p></header>
    {ok && <p className="ok" role="status">{ok}</p>}
    <section className="g card" aria-label="Receiving">
      <span className="k">Receiving · Cloudflare Email Routing</span>
      <p className="sub">All mail to these domains goes to Niko’s Worker. No schedule needed. Set each one up in Cloudflare (Email Routing on the <b>niko</b> subdomain, catch-all to the Worker): see DEPLOYMENT §1b-2.</p>
      <ul className="tool-list">{st.domains.map((d) => (
        <li key={d}><span className="tool-t"><b>{d}</b><span className="sub">MX · SPF · DKIM · DMARC in Cloudflare</span></span>
          <Switch on={!!s.domains[d]} onChange={(v) => void patch({ domains: { [d]: v } })} label={`Take mail for ${d}`} disabled={busy} /></li>
      ))}</ul>
    </section>
    <section className="g card" aria-label="Defaults for everyone">
      <span className="k">Defaults for everyone</span>
      <p className="sub">Niko gets its own address: <b>{st.defaultOn ? 'on' : 'off'}</b> for everyone (AI options · Smarter Niko · Niko’s email). Change it per person below. Emails each person can send a day: Limits (20 by default).</p>
      <label className="sub">Longest anyone can keep mail <select value={s.keepMax} onChange={(e) => void patch({ keepMax: Number(e.target.value) })}><option value={90}>90 days</option><option value={30}>30 days</option></select></label>
      <label className="sub">Largest email accepted <select value={s.maxMB} onChange={(e) => void patch({ maxMB: Number(e.target.value) })}><option value={10}>10 MB</option><option value={25}>25 MB</option></select> <span>Bigger ones are turned away with a note to the sender.</span></label>
    </section>
    <section className="g card" aria-label="Sending services">
      <span className="k">Sending services</span>
      <p className="sub">Tried in order. When one runs out for the day, Niko uses the next. Each needs both Niko mail domains added as sending domains (DEPLOYMENT §1b-2).</p>
      <ul className="tool-list">
        <li><span className="tool-t"><b>1. Resend</b><span className="sub">{st.sending.resend.ready ? `Already set up · ${st.sending.resend.today} of ${st.sending.resend.daily} today, sign-in mail included` : 'RESEND_API_KEY isn’t set'}</span></span>
          <label className="sub">A day <input type="number" min={0} style={{ width: 90 }} defaultValue={st.sending.resend.daily} key={`d${st.sending.resend.daily}`} onBlur={(e) => Number(e.target.value) !== st.sending.resend.daily && void patch({ send: { resendDaily: Number(e.target.value) } })} /></label></li>
        <li><span className="tool-t"><b>2. Brevo</b><span className="sub">{st.sending.brevo.ready ? `Key saved · ${st.sending.brevo.today} of ${st.sending.brevo.daily} today · backup` : 'Free: 300 a day. Add your API key to use it as a backup.'}</span></span>
          {st.sending.brevo.ready ? <button className="bt" disabled={busy} onClick={() => void run(() => api('/admin/email/brevo', { method: 'DELETE' }), 'Removed.')}>Remove key</button>
            : <form className="tool-acts" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api('/admin/email/brevo', { method: 'PUT', body: { key: brevo } }); setBrevo(''); }, 'Saved.'); }}>
              <input type="password" aria-label="Brevo API key" value={brevo} onChange={(e) => setBrevo(e.target.value)} placeholder="xkeysib-…" autoComplete="off" /><button className="bt" disabled={busy || !brevo.trim()}>Save</button></form>}</li>
        <li><span className="tool-t"><b>3. Cloudflare Email Sending</b><span className="sub">Needs Workers Paid · not available on Workers Free</span></span></li>
      </ul>
      <label className="sub">Always keep for sign-in and invite mail <input type="number" min={0} style={{ width: 80 }} defaultValue={st.sending.resend.reserve} key={`r${st.sending.resend.reserve}`} onBlur={(e) => Number(e.target.value) !== st.sending.resend.reserve && void patch({ send: { reserve: Number(e.target.value) } })} /> of {st.sending.resend.daily} a day on Resend. Niko mail stops using Resend before this is touched.</label>
    </section>
    <section className="g card" aria-label="Per person">
      <span className="k">Per person</span>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Person</th><th>Niko’s address</th><th>Sends a day</th><th>Today</th><th>On</th></tr></thead>
        <tbody>{st.people.map((p) => (
          <tr key={p.id}>
            <td>{p.name}</td>
            <td>{p.address ?? <span className="sub">Not set up yet</span>}</td>
            <td><select aria-label={`Emails ${p.name} can send a day`} value={p.ownLimit ? String(p.sendsADay) : ''} onChange={(e) => void person(p, { sendsADay: e.target.value ? Number(e.target.value) : null })}>
              <option value="">{p.ownLimit ? 'Default' : `${p.sendsADay} · default`}</option>{MAIL_SENDS_STEPS.map((n) => <option key={n} value={n}>{n}</option>)}</select></td>
            <td>{p.sentToday} sent · {p.receivedToday} in</td>
            <td><Switch on={p.on} onChange={(v) => void person(p, { on: v })} label={`Niko’s email for ${p.name}`} disabled={busy} /></td>
          </tr>
        ))}</tbody>
      </table></div>
    </section>
    <section className="g card" aria-label="Names nobody can take">
      <span className="k">Names nobody can take</span>
      <div className="tool-people">{st.builtInReserved.map((n) => <span key={n} className="pill">{n}</span>)}
        {s.reserved.map((n) => <span key={n} className="pill">{n} <button type="button" className="lnk" aria-label={`Allow ${n} again`} onClick={() => void patch({ reserved: s.reserved.filter((x) => x !== n) })}>×</button></span>)}</div>
      <form className="tool-acts" onSubmit={reserve}><input aria-label="Add a name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a name" maxLength={30} /><button className="bt" disabled={busy || !name.trim()}>Add</button></form>
    </section>
  </>;
}
