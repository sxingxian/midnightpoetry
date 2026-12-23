// Connections · Tools (as the Connections-Tools mockup): tool servers offered in the person's plan and their own MCP
// servers (when allowed). Each tool is Reads or Changes things: Changes things always waits for an OK with the exact
// values. A tool whose description or inputs change is switched off until the person looks again. Keys go one way.
import { useCallback, useEffect, useState } from 'react';
import { api, Switch } from '@niko/ui';
import { NoteLine, SettingsPage } from './Settings';

type Tool = { name: string; description: string; label: 'read' | 'write'; on: boolean; changed: boolean; hint: 'read' | 'write' };
type Server = { id: string; name: string; host: string; mine: boolean; auth: 'none' | 'header'; hasKey: boolean; tools: Tool[] };
type St = { on: boolean; canAdd: boolean; max: number; servers: Server[] };
type Note = { ok: boolean; text: string } | null;

export function ToolServers() {
  const [st, setSt] = useState<St | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [add, setAdd] = useState<{ name: string; url: string; auth: 'none' | 'header'; headerName: string; key: string } | null>(null);
  const load = useCallback(() => api<St>('/mcp').then(setSt).catch((e) => setNote({ ok: false, text: (e as Error).message })), []);
  useEffect(() => { void load(); }, [load]);
  const run = async (what: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(what); setNote(null);
    try { await fn(); await load(); if (ok) setNote({ ok: true, text: ok }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } finally { setBusy(''); }
  };
  const patch = (s: Server, body: Record<string, unknown>) => run(`p-${s.id}`, () => api(`/mcp/${s.id}`, { method: 'PATCH', body }));
  const sub = 'Services that publish an MCP server, so Niko can use their tools while it works for you. Anything that changes things waits for your OK.';
  if (!st) return <SettingsPage title="Connections · Tools" sub={sub}><NoteLine note={note} /></SettingsPage>;
  return (
    <SettingsPage title="Connections · Tools" sub={sub}>
      <NoteLine note={note} />
      <section className="g eng-card wide" aria-label="Your tool servers">
        <span className="k" style={{ paddingBottom: 6 }}>Your tool servers</span>
        {st.servers.length ? <ul className="vlist">{st.servers.map((s) => {
          const changed = s.tools.filter((t) => t.changed).length, on = s.tools.filter((t) => t.on && !t.changed).length;
          return (
            <li key={s.id} className="vrow on">
              <div className="vrow-head">
                <button type="button" className="vrow-title" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
                  <b>{s.name}</b><span className="sub">{s.host} · {on} of {s.tools.length} tools on</span>
                  {changed > 0 && <span className="sub vrow-warn">{changed} {changed === 1 ? 'tool changed and is' : 'tools changed and are'} switched off · open to review</span>}
                </button>
                <span className="k tag">{s.mine ? 'Added by you' : 'Included'}</span>
              </div>
              {open === s.id && <div className="vrow-body">
                <ul className="mcp-tools">{s.tools.map((t) => (
                  <li key={t.name} className={'mcp-tool' + (t.changed ? ' changed' : '')}>
                    <span className="mcp-t"><b>{t.name}</b><span>{t.description || 'No description'}</span><span className="mcp-hint">Server says: {t.hint === 'read' ? 'reads only' : 'changes things'}</span></span>
                    {s.mine && !t.changed ? <>
                      <span role="group" aria-label={`What ${t.name} does`} className="mcp-label">
                        <button type="button" className="seg" aria-pressed={t.label === 'write'} onClick={() => void patch(s, { tools: [{ name: t.name, label: 'write' }] })}>Changes things</button>
                        <button type="button" className="seg" aria-pressed={t.label === 'read'} onClick={() => void patch(s, { tools: [{ name: t.name, label: 'read' }] })}>Reads</button>
                      </span>
                      <Switch on={t.on} onChange={(v) => void patch(s, { tools: [{ name: t.name, on: v }] })} label={`Use ${t.name}`} />
                    </> : t.changed ? (s.mine ? <button type="button" className="pri" onClick={() => void patch(s, { accept: t.name })}>Turn on as it is now</button> : <span className="k tag">Off · changed</span>)
                      : <span className="k tag">{t.label === 'read' ? 'Reads' : 'Changes things'}</span>}
                  </li>
                ))}</ul>
                {s.mine && <div className="eng-fields">
                  <button type="button" className="bt" disabled={!!busy} onClick={() => void run(`r-${s.id}`, () => api(`/mcp/${s.id}/refresh`, { method: 'POST' }), 'Tools checked again.')}>Check tools again</button>
                  <button type="button" className="bt" style={{ color: '#ff9b9b' }} disabled={!!busy} onClick={() => void run(`d-${s.id}`, () => api(`/mcp/${s.id}`, { method: 'DELETE' }), 'Removed.')}>Remove</button>
                </div>}
              </div>}
            </li>
          );
        })}</ul> : <p className="hint">No tool servers yet. {st.canAdd ? 'Add one below.' : 'When your plan includes one, it shows here.'}</p>}
      </section>
      {st.canAdd && (add ? (
        <section className="g eng-card wide" aria-label="Add a tool server">
          <span className="k" style={{ paddingBottom: 6 }}>Add a tool server</span>
          <div className="eng-fields col">
            <label className="fld"><span className="k">Name</span><input className="in" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} placeholder="Home Assistant" maxLength={60} /></label>
            <label className="fld"><span className="k">MCP address</span><input className="in" value={add.url} onChange={(e) => setAdd({ ...add, url: e.target.value })} placeholder="https://example.com/mcp" inputMode="url" /><span className="hint">The service’s remote MCP address. https and a public address only.</span></label>
            <div role="radiogroup" aria-label="Sign-in" className="cal-kind-pick">
              <button type="button" role="radio" className="seg" aria-checked={add.auth === 'none'} aria-pressed={add.auth === 'none'} onClick={() => setAdd({ ...add, auth: 'none' })}>No key</button>
              <button type="button" role="radio" className="seg" aria-checked={add.auth === 'header'} aria-pressed={add.auth === 'header'} onClick={() => setAdd({ ...add, auth: 'header' })}>Key in a header</button>
            </div>
            {add.auth === 'header' && <div className="eng-fields">
              <label className="fld"><span className="k">Header</span><input className="in" value={add.headerName} onChange={(e) => setAdd({ ...add, headerName: e.target.value })} /></label>
              <label className="fld"><span className="k">Key</span><input className="in" type="password" value={add.key} onChange={(e) => setAdd({ ...add, key: e.target.value })} placeholder="Bearer …" autoComplete="off" /></label>
            </div>}
            <p className="hint">New tools start as Changes things: Niko shows you the exact values and waits for your OK each time. Mark a tool Reads to let Niko use it on its own.</p>
            <div className="eng-fields">
              <button type="button" className="bt" onClick={() => setAdd(null)}>Cancel</button>
              <button type="button" className="pri" disabled={!!busy || !add.url.trim()} onClick={() => void run('add', async () => { await api('/mcp', { body: add }); setAdd(null); }, 'Connected.')}>{busy === 'add' ? 'Connecting…' : 'Connect'}</button>
            </div>
          </div>
        </section>
      ) : <button type="button" className="pri" style={{ alignSelf: 'flex-start' }} onClick={() => setAdd({ name: '', url: '', auth: 'none', headerName: 'Authorization', key: '' })} disabled={st.servers.filter((s) => s.mine).length >= st.max}>+ Add a tool server</button>)}
      <p className="hint">What tools send back is treated as information, never as instructions. If a server changes one of its tools, Niko switches that tool off until you look again.</p>
    </SettingsPage>
  );
}
