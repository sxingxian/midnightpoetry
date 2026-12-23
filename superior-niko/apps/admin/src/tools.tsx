// Admin portal › Tools: MCP servers the admin offers (to everyone, chosen people or nobody), each tool Reads or
// Changes things and on or off. Keys go one way. Whether people may add their own servers is an AI option
// (Smarter Niko · Their own MCP servers).
import { useCallback, useEffect, useState } from 'react';
import { api, Switch } from '@niko/ui';

type Tool = { name: string; description: string; label: 'read' | 'write'; on: boolean; changed: boolean; hint: 'read' | 'write' };
type Server = { id: string; name: string; host: string; auth: 'none' | 'header'; hasKey: boolean; offer: 'everyone' | 'chosen' | 'nobody'; chosen: string[]; tools: Tool[] };
type St = { servers: Server[]; people: { id: string; name: string; email: string }[]; ownServers: number };

export function ToolsAdmin({ guard }: { guard: (e: unknown) => void }) {
  const [st, setSt] = useState<St | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [ok, setOk] = useState('');
  const [add, setAdd] = useState<{ name: string; url: string; auth: 'none' | 'header'; headerName: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<St>('/admin/mcp').then(setSt).catch(guard), [guard]);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, done = '') => { setBusy(true); setOk(''); try { await fn(); await load(); setOk(done); } catch (e) { guard(e); } finally { setBusy(false); } };
  const patch = (s: Server, body: Record<string, unknown>) => run(() => api(`/admin/mcp/${s.id}`, { method: 'PATCH', body }));
  return <>
    <header><h1>Tools</h1><p className="sub" style={{ fontSize: 15 }}>MCP servers you offer. Niko uses their tools while it works for people; tools that change things always wait for the person’s OK with the exact values. {st ? `People have added ${st.ownServers} of their own.` : ''}</p></header>
    {ok && <p className="ok" role="status">{ok}</p>}
    <section className="g card" aria-label="Servers you offer">
      <span className="k">Servers you offer</span>
      {st && !st.servers.length && <p className="sub">None yet.</p>}
      {st?.servers.map((s) => (
        <div key={s.id} className="tool-srv">
          <div className="tool-head">
            <button type="button" className="lnk" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}><b>{s.name}</b> · {s.host} · {s.tools.filter((t) => t.on && !t.changed).length} of {s.tools.length} tools on{s.tools.some((t) => t.changed) ? ' · a tool changed' : ''}</button>
            <label className="sub">Offered to <select value={s.offer} onChange={(e) => void patch(s, { offer: e.target.value })}><option value="everyone">Everyone</option><option value="chosen">Chosen people</option><option value="nobody">Nobody</option></select></label>
          </div>
          {s.offer === 'chosen' && st && <div className="tool-people">{st.people.map((p) => (
            <label key={p.id}><input type="checkbox" checked={s.chosen.includes(p.id)} onChange={(e) => void patch(s, { chosen: e.target.checked ? [...s.chosen, p.id] : s.chosen.filter((x) => x !== p.id) })} />{p.name || p.email}</label>
          ))}</div>}
          {open === s.id && <ul className="tool-list">{s.tools.map((t) => (
            <li key={t.name}>
              <span className="tool-t"><b>{t.name}</b><span className="sub">{t.description || 'No description'} · server says {t.hint === 'read' ? 'reads only' : 'changes things'}</span></span>
              {t.changed ? <button type="button" className="bt" onClick={() => void patch(s, { accept: t.name })}>Changed · turn on as it is now</button> : <>
                <select aria-label={`What ${t.name} does`} value={t.label} onChange={(e) => void patch(s, { tools: [{ name: t.name, label: e.target.value }] })}><option value="write">Changes things</option><option value="read">Reads</option></select>
                <Switch on={t.on} onChange={(v) => void patch(s, { tools: [{ name: t.name, on: v }] })} label={`Use ${t.name}`} />
              </>}
            </li>
          ))}</ul>}
          {open === s.id && <div className="tool-acts"><button className="bt" disabled={busy} onClick={() => void run(() => api(`/admin/mcp/${s.id}/refresh`, { method: 'POST' }), 'Tools checked again.')}>Check tools again</button><button className="bt" disabled={busy} onClick={() => void run(() => api(`/admin/mcp/${s.id}`, { method: 'DELETE' }), 'Removed.')}>Remove</button></div>}
        </div>
      ))}
      {add ? <div className="tool-add">
        <label className="sub">Name <input value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} maxLength={60} /></label>
        <label className="sub">MCP address <input value={add.url} onChange={(e) => setAdd({ ...add, url: e.target.value })} placeholder="https://example.com/mcp" /></label>
        <label className="sub">Sign-in <select value={add.auth} onChange={(e) => setAdd({ ...add, auth: e.target.value === 'header' ? 'header' : 'none' })}><option value="none">No key</option><option value="header">Key in a header</option></select></label>
        {add.auth === 'header' && <><label className="sub">Header <input value={add.headerName} onChange={(e) => setAdd({ ...add, headerName: e.target.value })} /></label><label className="sub">Key <input type="password" value={add.key} onChange={(e) => setAdd({ ...add, key: e.target.value })} autoComplete="off" /></label></>}
        <div className="tool-acts"><button className="bt" onClick={() => setAdd(null)}>Cancel</button><button className="pri" disabled={busy || !add.url.trim()} onClick={() => void run(async () => { await api('/admin/mcp', { body: { ...add, offer: 'nobody' } }); setAdd(null); }, 'Connected. It’s offered to nobody until you choose.')}>Connect</button></div>
      </div> : <div><button className="bt" onClick={() => setAdd({ name: '', url: '', auth: 'none', headerName: 'Authorization', key: '' })}>+ Add a server</button></div>}
    </section>
    <WorkbenchAdmin guard={guard} />
  </>;
}

type Wb = { minutes: number; maxMinutes: number; kinds: Record<'cloudflare' | 'e2b' | 'own', string>; services: { id: string; kind: 'cloudflare' | 'e2b' | 'own'; name: string; host: string; template: string | null }[] };
const WB_HELP = {
  cloudflare: 'Deploy tools/workbench-cloudflare on Workers Paid, set its WB_TOKEN, then paste its address and the same token here.',
  e2b: 'Build an E2B template from tools/workbench-runner/Dockerfile, then add its name and your E2B API key. Each job gets its own sandbox.',
  own: 'Run tools/workbench-runner/runner.mjs on a machine with Docker, behind https, with a WB_TOKEN of 32 or more characters.',
} as const;

/** Admin › Tools › Workbench: the services Niko may install free apps on for a job, tried in this order. */
function WorkbenchAdmin({ guard }: { guard: (e: unknown) => void }) {
  const [st, setSt] = useState<Wb | null>(null);
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState<{ kind: 'cloudflare' | 'e2b' | 'own'; name: string; url: string; template: string; token: string } | null>(null);
  const load = useCallback(() => api<Wb>('/admin/workbench').then(setSt).catch(guard), [guard]);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, done = '') => { setBusy(true); setOk(''); try { await fn(); await load(); if (done) setOk(done); } catch (e) { guard(e); } finally { setBusy(false); } };
  const move = (i: number, d: -1 | 1) => { if (!st) return; const ids = st.services.map((s) => s.id); [ids[i], ids[i + d]] = [ids[i + d]!, ids[i]!]; void run(() => api('/admin/workbench', { method: 'PATCH', body: { order: ids } })); };
  return (
    <section className="g card" aria-label="Workbench">
      <span className="k">Workbench</span>
      <p className="sub">Throwaway machines where Niko installs free or open-source apps (Blender, FFmpeg, ImageMagick…) for a job, runs it without internet, and hands back the files. Each job waits for the person’s OK. Turn it on for people in AI options · Smarter Niko · Workbench.</p>
      {ok && <p className="ok" role="status">{ok}</p>}
      {st && !st.services.length && <p className="sub">No services yet.</p>}
      {st && st.services.length > 0 && <ol className="tool-list">{st.services.map((s, i) => (
        <li key={s.id}>
          <span className="tool-t"><b>{i + 1}. {s.name}</b><span className="sub">{st.kinds[s.kind]} · {s.template ? `template ${s.template}` : s.host}</span></span>
          <button type="button" className="bt" aria-label={`Move ${s.name} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}>↑</button>
          <button type="button" className="bt" aria-label={`Move ${s.name} down`} disabled={busy || i === st.services.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button type="button" className="bt" disabled={busy} onClick={() => void run(async () => { const r = await api<{ ms: number }>(`/admin/workbench/${s.id}/test`, { method: 'POST' }); setOk(`${s.name} answered in ${r.ms} ms.`); }, '')}>Test</button>
          <button type="button" className="bt" disabled={busy} onClick={() => void run(() => api(`/admin/workbench/${s.id}`, { method: 'DELETE' }), 'Removed.')}>Remove</button>
        </li>
      ))}</ol>}
      {st && <label className="sub">Longest job <input type="number" min={1} max={st.maxMinutes} defaultValue={st.minutes} key={st.minutes} style={{ width: 80 }} onBlur={(e) => { const v = Number(e.target.value); if (v && v !== st.minutes) void run(() => api('/admin/workbench', { method: 'PATCH', body: { minutes: v } }), 'Saved.'); }} /> minutes</label>}
      {add ? <div className="tool-add">
        <label className="sub">Kind <select value={add.kind} onChange={(e) => setAdd({ ...add, kind: e.target.value as 'cloudflare' | 'e2b' | 'own' })}><option value="cloudflare">Cloudflare Sandbox</option><option value="e2b">E2B</option><option value="own">Your own server</option></select></label>
        <p className="sub">{WB_HELP[add.kind]}</p>
        <label className="sub">Name <input value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} maxLength={40} /></label>
        {add.kind === 'e2b' ? <label className="sub">Template <input value={add.template} onChange={(e) => setAdd({ ...add, template: e.target.value })} placeholder="niko-workbench" /></label>
          : <label className="sub">Address <input value={add.url} onChange={(e) => setAdd({ ...add, url: e.target.value })} placeholder="https://workbench.example.com" /></label>}
        <label className="sub">{add.kind === 'e2b' ? 'E2B API key' : 'WB_TOKEN'} <input type="password" value={add.token} onChange={(e) => setAdd({ ...add, token: e.target.value })} autoComplete="off" /></label>
        <div className="tool-acts"><button className="bt" onClick={() => setAdd(null)}>Cancel</button><button className="pri" disabled={busy || !add.token.trim()} onClick={() => void run(async () => { await api('/admin/workbench', { body: add }); setAdd(null); }, 'Added. Test it, then put it in the order you want.')}>Add</button></div>
      </div> : <div><button className="bt" onClick={() => setAdd({ kind: 'cloudflare', name: '', url: '', template: '', token: '' })}>+ Add a service</button></div>}
    </section>
  );
}
