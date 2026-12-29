// Settings: alerts while Niko is closed. The browser's own question comes only after the person switches this on here.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api, Switch } from '@niko/ui';
import type { AlertPrefs } from '@niko/shared';

type State = { key: string; telegram: { bot: string | null; linked: boolean }; /** Astro is linked. */ astro: boolean; zorix: boolean; /** An app with news to send is linked. */ apps: boolean; prefs: AlertPrefs; devices: { id: string; name: string; since: string; here: boolean }[] };
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
/** An iPhone or iPad gives alerts only to an app opened from its Home Screen. */
const needsHome = () => (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))) && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && !(navigator as { standalone?: boolean }).standalone;
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const current = async () => (can() ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null : null);
async function subscribe(key: string) {
  const reg = await navigator.serviceWorker.ready, want = bytes(key), old = await reg.pushManager.getSubscription();
  // Made for another key (another Niko on this browser, or a new one): it can't be used.
  const same = old?.options.applicationServerKey && String(new Uint8Array(old.options.applicationServerKey)) === String(want);
  if (old && !same) await old.unsubscribe();
  const sub = same ? old : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  await api('/superior/alerts/here', { method: 'POST', body: { sub: sub!.toJSON(), zone: zone() } });
}
/** When the app opens where alerts are allowed: the browser may have renewed how it is reached, or the person may be in
 *  another time zone. */
export async function keepAlerts(prefs: AlertPrefs | undefined): Promise<void> {
  if (!prefs) return;
  const granted = can() && Notification.permission === 'granted';
  const s = await api<State>('/superior/alerts');
  if (granted && s.devices.some((d) => d.here)) await subscribe(s.key); else if (((granted && s.devices.length) || s.telegram.linked) && prefs.zone !== zone()) await api('/superior/alerts', { method: 'PUT', body: { zone: zone() } });
}

const WHAT: ['moved' | 'overlap' | 'rain', string, string][] = [['moved', 'A plan moves', 'In your calendar, today or tomorrow'], ['overlap', 'Two things overlap', 'Your calendar and Zyra shifts, today or tomorrow'], ['rain', 'Rain just before something', 'Needs your home place, set under Weather']];
export function AlertRows({ quiet }: { quiet: boolean }) {
  const [s, setS] = useState<State | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [home, setHome] = useState(false), [sub, setSub] = useState(false), [start, setStart] = useState('');
  const load = useCallback(async () => { try { const [x, y] = await Promise.all([api<State>('/superior/alerts'), current().catch(() => null)]); setS(x); setSub(!!y); } catch (e) { setNote((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  // Back from Telegram, where Start was pressed. A link that has run out is taken away.
  useEffect(() => { if (!start) return; const out = setTimeout(() => setStart(''), 9.5 * 60_000), back = () => { if (document.visibilityState === 'visible') void load(); }; document.addEventListener('visibilitychange', back); window.addEventListener('focus', back); return () => { clearTimeout(out); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); }; }, [start, load]);
  const run = async (f: () => Promise<unknown>, done = '') => { setBusy(true); setNote(''); try { await f(); setNote(done); } catch (e) { setNote((e as Error).message || 'That didn’t work. Try again in a moment.'); } finally { await load(); setBusy(false); } };
  const row = (key: string, t: string, d: string, right?: ReactNode) => <div className="row" key={key}><span className="txt"><b>{t}</b><span className="sub">{d}</span></span>{right}</div>;
  if (quiet) return row('off', 'Alerts on this device', 'Niko only speaks when you ask, so alerts are off. Choose “On screen” above to use them.', <span className="k later">Off</span>);
  if (!s) return row('wait', 'Alerts on this device', note || 'Looking…');
  const here = s.devices.find((d) => d.here), on = !!here && sub && Notification.permission === 'granted', p = s.prefs;
  const turnOn = () => {
    if (needsHome()) { setHome(true); return; }
    if (!can()) { setNote('This browser can’t show alerts. Try another one, or your phone.'); return; }
    // Asked straight from the tap, as browsers require.
    void Notification.requestPermission().then((r) => (r === 'granted' ? run(() => subscribe(s.key), 'Alerts are on. Send a test to see one.') : setNote(r === 'denied' ? 'Your browser is blocking alerts from this site. Allow notifications in its settings for this site, then try again.' : 'Alerts stay off.')));
  };
  const turnOff = () => run(async () => { if (here) await api(`/superior/alerts/${here.id}`, { method: 'DELETE' }); await (await current())?.unsubscribe(); }, 'Alerts are off on this device.');
  const tg = s.telegram, telegram = !tg.bot
    ? row('tg', 'Updates on Telegram', 'First connect your own bot, under Messaging. Make a new one for Niko: a bot can only listen to one app.', <span className="k later">Not set up</span>)
    : tg.linked ? <>
      {row('tg', 'Updates on Telegram', `On, in your chat with ${tg.bot}.`, <Switch on onChange={() => { if (!busy) { setStart(''); void run(() => api('/superior/alerts/telegram', { method: 'DELETE' }), 'Nothing more is sent to Telegram.'); } }} label="Updates on Telegram" />)}
      {row('tg-test', 'Send a test to Telegram', 'It should arrive in a few seconds.', <button className="bt" disabled={busy} onClick={() => void run(() => api('/superior/alerts/telegram/test', { method: 'POST' }), 'Sent to Telegram.')}>Send</button>)}
    </>
    : start ? row('tg', 'Now press Start in Telegram', 'The link works once, for ten minutes. Come back here afterwards.', <a className="bt" href={start} target="_blank" rel="noopener noreferrer">Open Telegram</a>)
    : row('tg', 'Updates on Telegram', `Link your own chat with ${tg.bot}. Nobody else who writes to the bot gets anything.`, <button className="bt" disabled={busy} onClick={() => void run(async () => setStart((await api<{ url: string }>('/superior/alerts/telegram', { method: 'POST', body: { zone: zone() } })).url))}>Link my chat</button>);
  const set = (x: Partial<AlertPrefs>) => run(async () => { setS({ ...s, prefs: { ...p, ...x } }); await api('/superior/alerts', { method: 'PUT', body: x }); });
  return <>
    {row('on', 'Alerts on this device', on ? 'On. While it’s closed, Niko looks at your day about every 15 minutes, from 07:00 to 22:00.' : s.telegram.linked || s.devices.some((d) => !d.here) ? 'Off. This device gets no alerts.' : 'Off. Niko looks at nothing while it’s closed.', <Switch on={on} onChange={(v) => { if (!busy) void (v ? turnOn() : turnOff()); }} label="Alerts on this device" />)}
    {home && !on && <div className="row"><span className="txt"><b>First, put Niko on your Home Screen</b><span className="sub">1. Tap the Share button in your browser.<br />2. Choose “Add to Home Screen”.<br />3. Open Niko from its new icon, and turn alerts on there.<br />iPhones and iPads only allow alerts from there.</span></span></div>}
    {note && <p className="sub al-note" role="status">{note}</p>}
    {telegram}
    {(on || tg.linked) && <>
      {WHAT.map(([k, t, d]) => row(k, t, d, <Switch on={p[k]} onChange={(v) => void set({ [k]: v })} label={t} />))}
      {row('notice', 'What Niko notices', p.notice ? 'On. Up to three times a day, your AI looks at your calendar, who wrote to you and about what, and the apps it may read. It speaks up only when something deserves it.' : 'Off. Nothing goes to your AI while Niko is closed. Turn it on and Niko looks over your day by itself, up to three times.', <Switch on={p.notice} onChange={(v) => void set({ notice: v })} label="What Niko notices" />)}
      {row('morning', 'A morning summary', 'What’s on today, once', <Switch on={p.morning} onChange={(v) => void set({ morning: v })} label="A morning summary" />)}
      {tg.linked && row('card', 'Your card from Astro', s.astro ? 'Niko draws today’s card for you and sends it to Telegram in the morning. If you’ve drawn one, it sends that.' : 'Link Astro first, on its page in Apps.', s.astro || p.card ? <Switch on={p.card} onChange={(v) => void set({ card: v })} label="Your card from Astro" /> : <span className="k later">Not linked</span>)}
      {tg.linked && row('apps', 'News from your apps', s.apps ? 'What waits for you, and what changed since the last message. It goes to Telegram in the morning.' : 'Link an app first, on its page in Apps.', s.apps || p.apps ? <Switch on={p.apps} onChange={(v) => void set({ apps: v })} label="News from your apps" /> : <span className="k later">Not linked</span>)}
      {(p.morning || ((p.card || p.apps) && tg.linked)) && row('at', 'Morning time', 'Where you are', <input type="time" className="in al-at" value={p.at} aria-label="Morning time" onChange={(e) => { if (e.target.value) setS({ ...s, prefs: { ...p, at: e.target.value } }); }} onBlur={(e) => { if (e.target.value) void set({ at: e.target.value }); }} />)}
      {tg.linked && row('bots', 'What your Zorix bots did', s.zorix ? 'How much they finished and published today, in the evening. Nothing is sent on a day they did nothing.' : 'Link Zorix first, on its page in Apps.', s.zorix || p.bots ? <Switch on={p.bots} onChange={(v) => void set({ bots: v })} label="What your Zorix bots did" /> : <span className="k later">Not linked</span>)}
      {p.bots && tg.linked && row('late', 'Evening time', 'Where you are', <input type="time" className="in al-at" value={p.late} aria-label="Evening time" onChange={(e) => { if (e.target.value) setS({ ...s, prefs: { ...p, late: e.target.value } }); }} onBlur={(e) => { if (e.target.value) void set({ late: e.target.value }); }} />)}
      {row('names', 'Show names in alerts', p.names ? `On: anyone who can see your screen can read them${tg.linked ? ', and Telegram keeps them in your chat' : ''}.` : 'Off: alerts give times only. You see the names once you open Niko.', <Switch on={p.names} onChange={(v) => void set({ names: v })} label="Show names in alerts" />)}
      {on && row('test', 'Send a test alert', 'At most three alerts a day, plus the summary. None between 22:00 and 07:00.', <button className="bt" disabled={busy} onClick={() => void run(() => api('/superior/alerts/test', { method: 'POST' }), 'Sent. It should show in a few seconds.')}>Send</button>)}
    </>}
    {s.devices.filter((d) => !d.here).map((d) => row(d.id, d.name, `Alerts on since ${new Date(d.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`, <button className="bt" disabled={busy} aria-label={`Remove alerts from ${d.name}`} onClick={() => void run(() => api(`/superior/alerts/${d.id}`, { method: 'DELETE' }), `${d.name} gets no more alerts.`)}>Remove</button>))}
  </>;
}
