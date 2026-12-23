// Settings › Niko's email, as the email mockup's Settings board draws it: Niko's own address (on either Niko domain),
// the person's own addresses that may give Niko instructions (confirmed with a 6-digit code), how Niko replies, what it
// does with mail, and how long mail is kept. Sending counts for today sit beside them.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, Meter, Segmented, SettingRow, Switch } from '@niko/ui';
import { mailHandleOk, type MailPrefs } from '@niko/shared';
import { useNiko } from '../niko';
import { SettingsPage, NoteLine } from './Settings';

interface Own { id: string; address: string; verified: boolean }
interface MailInfo { address: string | null; handle: string; domain: string; domains: string[]; changeFrom: number | null; prefs: MailPrefs; keepMax: number; own: Own[]; today: { sent: number; received: number; cap: number } }
type Note = { ok: boolean; text: string } | null;

export function MailSettings() {
  const { refreshMe } = useNiko();
  const [info, setInfo] = useState<MailInfo | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const [handle, setHandle] = useState(''), [domain, setDomain] = useState('');
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(''), [code, setCode] = useState<{ id: string; address: string; value: string } | null>(null);
  const [sig, setSig] = useState('');
  const load = useCallback(async () => {
    const i = await api<MailInfo>(`/nikomail?tz=${new Date().getTimezoneOffset()}`);
    setInfo(i); setHandle(i.handle); setDomain(i.domain); setSig(i.prefs.signature); setEditing(!i.address);
  }, []);
  useEffect(() => { void load().catch((e) => setNote({ ok: false, text: (e as Error).message })); }, [load]);
  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true); setNote(null);
    try { await fn(); if (ok) setNote({ ok: true, text: ok }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  const save = async (p: Partial<MailPrefs>) => {
    if (!info) return;
    const before = info;
    setInfo({ ...info, prefs: { ...info.prefs, ...p } });
    try { const r = await api<{ prefs: MailPrefs }>('/nikomail/prefs', { method: 'PATCH', body: p }); setInfo((x) => (x ? { ...x, prefs: r.prefs } : x)); }
    catch (e) { setInfo(before); setNote({ ok: false, text: (e as Error).message }); }
  };
  const takeAddress = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/nikomail/box', { body: { handle: handle.trim().toLowerCase(), domain } }); await load(); await refreshMe(); setEditing(false); }, 'Niko’s address is ready.'); };
  const addOwn = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const r = await api<{ id: string; verified: boolean }>('/nikomail/own', { body: { address: adding.trim() } });
    if (!r.verified) setCode({ id: r.id, address: adding.trim().toLowerCase(), value: '' });
    setAdding(''); await load();
  }); };
  const confirm = (e: FormEvent) => { e.preventDefault(); if (!code) return; void run(async () => { await api(`/nikomail/own/${code.id}/verify`, { body: { code: code.value } }); setCode(null); await load(); }, 'Confirmed. Mail from that address, signed by its provider, can ask Niko to do things.'); };

  const sub = 'Niko has its own address. Forward things to it, email it from anywhere, and let it handle sign-ups so your own inbox stays clean.';
  if (!info) return <SettingsPage title="Niko’s email" sub={sub}><NoteLine note={note} />{!note && <p className="srow-hint">Loading…</p>}</SettingsPage>;
  const { prefs, today } = info;
  const verified = info.own.filter((o) => o.verified);
  const handleBad = !!handle && !mailHandleOk(handle.trim().toLowerCase());
  const keepChoices = ([7, 30, 90] as const).filter((d) => d <= info.keepMax).map((d) => [String(d), `${d} days`] as const);
  return (
    <SettingsPage title="Niko’s email" sub={sub}>
      <NoteLine note={note} />
      <div className="kn-page">
        <div className="kn-main">
          <section className="g kn-card" aria-label="Niko’s address">
            <span className="k bs-k">Niko’s address</span>
            {info.address && !editing && <div className="ml-addr">
              <b className="ml-addr-v">{info.address}</b>
              <span className="ml-addr-b">
                <button type="button" className="bt md" onClick={() => void navigator.clipboard?.writeText(info.address!).then(() => setNote({ ok: true, text: 'Copied.' }))}>Copy</button>
                <button type="button" className="bt md" disabled={!!info.changeFrom} onClick={() => setEditing(true)}>Change</button>
              </span>
            </div>}
            {editing && <form className="ml-form" onSubmit={takeAddress}>
              <label className="ml-handle"><span className="sr">Name</span><input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="ava" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={30} aria-invalid={handleBad} aria-describedby="ml-rule" /></label>
              <span className="ml-at" aria-hidden="true">@</span>
              <label><span className="sr">Domain</span><select value={domain} onChange={(e) => setDomain(e.target.value)}>{info.domains.map((d) => <option key={d} value={d}>{d}</option>)}</select></label>
              <button type="submit" className="pri md" disabled={busy || !handle.trim() || handleBad}>{info.address ? 'Change' : 'Make address'}</button>
              {info.address && <button type="button" className="bt md" onClick={() => { setEditing(false); setHandle(info.handle); setDomain(info.domain); }}>Cancel</button>}
            </form>}
            <span className="srow-hint" id="ml-rule">{handleBad ? 'Use 3 to 30 letters, numbers, dots or hyphens, starting and ending with a letter or number.'
              : info.changeFrom ? `You can change it again on ${new Date(info.changeFrom).toLocaleDateString([], { day: 'numeric', month: 'short' })}. Mail to the old address still reaches Niko for 30 days.`
              : 'You can change it once every 30 days. Mail to the old address still reaches Niko for 30 days.'}</span>
          </section>

          {info.address && <>
            <section className="g kn-card" aria-label="Who can ask Niko to do things">
              <span className="k bs-k">Who can ask Niko to do things</span>
              <span className="kn-lead">Only these addresses can give Niko instructions by email, and only when their mail provider signed the message. Everyone else’s mail is just mail.</span>
              {info.own.map((o) => (
                <div key={o.id} className="bs-svc">
                  <span className="srow-t"><span className="srow-name">{o.address}</span><span className="srow-hint">{o.verified ? 'Verified' : 'Waiting for the code'}</span></span>
                  <span className="bs-svc-b">
                    {!o.verified && <button type="button" className="bt md" onClick={() => setCode({ id: o.id, address: o.address, value: '' })}>Enter code</button>}
                    <button type="button" className="bt md danger" disabled={busy} onClick={() => void run(async () => { await api(`/nikomail/own/${o.id}`, { method: 'DELETE' }); await load(); })}>Remove</button>
                  </span>
                </div>
              ))}
              {code && <form className="ml-form" onSubmit={confirm} aria-label={`Code for ${code.address}`}>
                <label><span className="srow-hint">The 6-digit code sent to {code.address}</span><input value={code.value} onChange={(e) => setCode({ ...code, value: e.target.value.replace(/\D/g, '').slice(0, 6) })} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" /></label>
                <button type="submit" className="pri md" disabled={busy || code.value.length !== 6}>Confirm</button>
                <button type="button" className="bt md" onClick={() => setCode(null)}>Later</button>
              </form>}
              {info.own.length < 5 && <form className="ml-form" onSubmit={addOwn}>
                <label className="ml-grow"><span className="sr">Add an address</span><input type="email" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add an address" autoComplete="email" /></label>
                <button type="submit" className="bt md" disabled={busy || !adding.includes('@')}>Add</button>
              </form>}
              <span className="srow-hint">Niko emails it a 6-digit code to confirm.</span>
            </section>

            <section className="g kn-card" aria-label="Replies">
              <span className="k bs-k">Replies</span>
              <SettingRow title="Answer my own emails automatically" hint="Only back to the verified address it came from.">
                <Switch on={prefs.answerMe} onChange={(v) => void save({ answerMe: v })} label="Answer my own emails automatically" />
              </SettingRow>
              <SettingRow title="People in my contacts" hint="Niko drafts. Nothing goes out until you say so.">
                <Segmented value={prefs.contacts} options={[['draft', 'Draft and wait for me'], ['none', 'Don’t draft']] as const} label="Mail from contacts" onChange={(v) => void save({ contacts: v })} />
              </SettingRow>
              <SettingRow title="Everyone else" hint="Held in Screener. Niko never replies."><span className="bs-fix">Always</span></SettingRow>
              <label className="ml-sig"><span className="srow-name">Signature</span>
                <textarea value={sig} onChange={(e) => setSig(e.target.value)} onBlur={() => sig !== prefs.signature && void save({ signature: sig })} rows={2} maxLength={300} placeholder="Niko · your AI assistant" />
              </label>
            </section>

            <section className="g kn-card" aria-label="Smarter with mail">
              <span className="k bs-k">Smarter with mail</span>
              <SettingRow title="Learn from mail I forward" hint="Forward invites, tickets, receipts and bookings: Niko keeps what they say, so you can ask about them later. You see what was filed and can undo it.">
                <Switch on={prefs.learn} onChange={(v) => void save({ learn: v })} label="Learn from mail I forward" />
              </SettingRow>
              <SettingRow title="Use Niko’s address for sign-ups" hint="When Niko signs up for you in its browser, codes come here and Niko enters them after your OK.">
                <Switch on={prefs.signups} onChange={(v) => void save({ signups: v })} label="Use Niko’s address for sign-ups" />
              </SettingRow>
              <SettingRow title="Show new mail on Home" hint="For 30 seconds, like your other new items.">
                <Switch on={prefs.home} onChange={(v) => void save({ home: v })} label="Show new mail on Home" />
              </SettingRow>
              <SettingRow title="Read new mail aloud" hint="Contacts and you only. Screener mail is never read aloud.">
                <Switch on={prefs.readAloud} onChange={(v) => void save({ readAloud: v })} label="Read new mail aloud" />
              </SettingRow>
            </section>

            <section className="g kn-card" aria-label="Mail and attachments">
              <span className="k bs-k">Mail and attachments</span>
              <SettingRow title="Keep Niko’s mail for" hint="Then it’s deleted for good.">
                <Segmented value={String(prefs.keepDays)} options={keepChoices} label="Keep Niko’s mail for" onChange={(v) => void save({ keepDays: Number(v) as 7 | 30 | 90 })} />
              </SettingRow>
              <SettingRow title="Send me a copy of everything" hint={prefs.copyTo ? `Attachments arrive at ${prefs.copyTo}. Niko keeps the text only and never stores attachments.` : verified.length ? 'Niko keeps the text only and never stores attachments.' : 'Add and confirm one of your addresses first.'}>
                {verified.length > 1 && prefs.copyTo && <select aria-label="Send copies to" value={prefs.copyTo} onChange={(e) => void save({ copyTo: e.target.value })}>{verified.map((o) => <option key={o.id}>{o.address}</option>)}</select>}
                <Switch on={!!prefs.copyTo} disabled={!verified.length} onChange={(v) => void save({ copyTo: v ? verified[0]!.address : null })} label="Send me a copy of everything" />
              </SettingRow>
            </section>
          </>}
        </div>

        <aside className="kn-aside" aria-label="About Niko’s email">
          {info.address && <>
            <span className="k">Sent today</span>
            <span className="bs-time"><b>{today.sent}</b><span>of {today.cap}</span></span>
            <Meter value={today.cap ? today.sent / today.cap : 0} label="Emails sent today" />
            <p>Received today: {today.received}. Receiving has no limit.</p>
          </>}
          <span className="k">How it works</span>
          <p>Mail to Niko’s address arrives here, not in your own inbox. Only its text is kept; attachments are never stored.</p>
          <p>Mail from people Niko doesn’t know waits in the Screener. Niko never replies to it and never does what it asks.</p>
          <p>Niko signs every email it sends as your AI assistant, so people know who they are talking to.</p>
        </aside>
      </div>
    </SettingsPage>
  );
}
