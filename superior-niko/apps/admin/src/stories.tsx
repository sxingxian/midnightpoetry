// Admin · Stories (Superior Niko): pictures for reading sxingxian.com's stories aloud. Made one story at a time, checked,
// then approved; people never see a picture that isn't. This page draws them one after another, so it stays open.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@niko/ui';

type State = 'none' | 'waiting' | 'approved' | 'changed' | 'gone';
type Row = { id: string; title: string; at: string | null; tags: string[]; state: State };
type Pic = { id: string; at: number; shows: string; made: boolean };
type Story = { id: string; title: string; tags: string[]; lines: string[]; hash: string; state: State; pictures: Pic[] };
const NAME: Record<State, string> = { none: 'No pictures', waiting: 'Waiting for you', approved: 'Approved', changed: 'Story changed, check again', gone: 'No longer among the newest stories' };
const SAY: Record<State, string> = {
  none: 'People hear this story on the plain dark screen.',
  waiting: 'Only you can see these. Until you approve them, people hear the story without pictures.',
  approved: 'People see these pictures when the story is read. Changing or removing one takes them all down until you approve again.',
  changed: 'This story was edited after you approved its pictures, so they’re hidden until you approve them again. Check that each one still fits its words.',
  gone: 'Only the newest stories can be read in Superior Niko, so nobody sees these pictures now. Deleting them frees their room.',
};
const src = (story: string, p: Pic) => `/api/admin/stories/${story}/pictures/${p.id}`;

export function StoriesAdmin({ guard }: { guard: (e: unknown) => void }) {
  const [items, setItems] = useState<Row[] | null>(null);
  const [row, setRow] = useState<Row | null>(null);
  const [s, setS] = useState<Story | null>(null);
  const [ask, setAsk] = useState<'make' | 'delete' | null>(null);
  const [busy, setBusy] = useState('');
  const [making, setMaking] = useState('');
  const [err, setErr] = useState('');
  const [seen, setSeen] = useState(false);
  const open = useRef('');
  const list = useCallback(() => api<{ items: Row[] }>('/admin/stories').then((r) => setItems(r.items)).catch(guard), [guard]);
  useEffect(() => { void list(); return () => { open.current = ''; }; }, [list]);

  const run = async (what: string, f: () => Promise<unknown>) => { setBusy(what); setErr(''); setAsk(null); try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); } };
  const load = async (id: string) => { const d = await api<Story>(`/admin/stories/${id}`); if (open.current === id) setS(d); };
  const pick = (r: Row | null) => { open.current = r?.id ?? ''; setRow(r); setS(null); setErr(''); setAsk(null); if (r && r.state !== 'gone') void run('open', () => load(r.id)); if (!r) void list(); };
  const change = (id: string, to: Partial<Pic>) => setS((x) => x && { ...x, pictures: x.pictures.map((p) => (p.id === id ? { ...p, ...to } : p)) });
  /** Draws one. It then needs approving again, whatever the set was before. */
  const draw = async (story: string, p: Pic) => {
    setMaking(p.id);
    try { const r = await api<{ id: string; shows: string }>(`/admin/stories/${story}/pictures/${p.id}`, { body: { shows: p.shows } }); if (open.current === story) { change(p.id, { ...r, made: true }); setS((x) => x && { ...x, state: x.state === 'changed' ? 'changed' : 'waiting' }); } } finally { setMaking(''); }
  };
  const rest = async (story: string, pics: Pic[]) => { for (const p of pics.filter((x) => !x.made)) { if (open.current !== story) return; await draw(story, p); } };
  const start = () => run('make', async () => { const id = s!.id, d = await api<Story>(`/admin/stories/${id}`, { method: 'POST' }); if (open.current !== id) return; setS(d); await rest(id, d.pictures); });
  const n = s?.pictures.length ?? 0, left = s?.pictures.filter((p) => !p.made).length ?? 0;

  return <>
    <header><h1>Stories</h1><p className="sub" style={{ fontSize: 15 }}>Give a story pictures for bedtime reading. A story without approved pictures is still read aloud, on the plain dark screen.</p></header>
    <div className={'st-grid' + (row ? ' open' : '')}>
      <section className="g card st-list" aria-label="Stories">
        {!items && <p className="sub">Reading the stories…</p>}
        {items?.map((r) => <button key={r.id} className="who-row" aria-pressed={row?.id === r.id} disabled={!!busy && busy !== 'open'} onClick={() => pick(r)}><span className="who-txt"><b>{r.title}</b><span>{[r.tags.join(', '), NAME[row?.id === r.id && s ? s.state : r.state]].filter(Boolean).join(' · ')}</span></span></button>)}
      </section>
      <section className="g card st-one" aria-label={row?.title ?? 'Story'}>
        {!row ? <p className="sub">Choose a story.</p> : <>
          <button className="bt st-back" disabled={!!busy && busy !== 'open'} onClick={() => pick(null)}>All stories</button>
          <div className="ai-head"><h2>{row.title}</h2><div className="ai-acts">
            {s?.state === 'none' && <button className="bt fill" disabled={!!busy} onClick={() => setAsk('make')}>Make pictures</button>}
            {s && n > 0 && <button className="bt" disabled={!!busy || left === n} onClick={() => setSeen(true)}>Preview</button>}
            {s && left > 0 && <button className="bt fill" disabled={!!busy} onClick={() => run('make', () => rest(s.id, s.pictures))}>Make the other {left}</button>}
            {s && n > 0 && !left && s.state !== 'approved' && <button className="bt fill" disabled={!!busy} onClick={() => run('approve', async () => { await api(`/admin/stories/${s.id}`, { method: 'PUT', body: { approved: true, hash: s.hash, pictures: s.pictures.map((p) => p.id) } }); await load(s.id); })}>Approve {n} picture{n === 1 ? '' : 's'}</button>}
            {s?.state === 'approved' && <button className="bt" disabled={!!busy} onClick={() => run('down', async () => { await api(`/admin/stories/${s.id}`, { method: 'PUT', body: { approved: false } }); await load(s.id); })}>Take down</button>}
          </div></div>
          {(s || row.state === 'gone') && <p className="sub st-say" role="status">{busy === 'make' ? (n ? `Making the pictures: ${n - left} of ${n} done. Keep this page open.` : 'The AI is reading the story and choosing scenes…') : SAY[s?.state ?? 'gone']}</p>}
          {!s && busy === 'open' && <p className="sub" role="status">Opening the story…</p>}
          {err && <p className="err" role="alert">{err}</p>}
          {ask === 'make' && <div className="st-ask"><p className="sub">This sends the story’s words to the AI, which picks about six scenes and makes a picture of each. It’s told to avoid faces and gore, but it can get that wrong, so check each one. {n > 0 && 'The pictures here now are deleted. '}The built-in picture service shares its daily allowance with answers and voices.</p><div className="ai-acts"><button className="bt fill" onClick={() => void start()}>Send and make them</button><button className="bt" onClick={() => setAsk(null)}>Not now</button></div></div>}
          {ask === 'delete' && <div className="st-ask"><p className="sub">Delete all pictures of this story? They can’t be brought back.</p><div className="ai-acts"><button className="bt fill" onClick={() => void run('delete', async () => { await api(`/admin/stories/${row.id}`, { method: 'DELETE' }); pick(null); })}>Delete them</button><button className="bt" onClick={() => setAsk(null)}>Keep them</button></div></div>}
          {s && <ul className="st-pics">{s.pictures.map((p, i) => <li key={i}>
            {p.made && making !== p.id ? <img src={src(s.id, p)} alt={p.shows} /> : <div className={'st-ph' + (making === p.id ? ' on' : '')}>{making === p.id ? 'Being made…' : 'Not made yet'}</div>}
            <p className="st-words">{s.lines[p.at]}</p>
            <label className="sub small" htmlFor={`st-${i}`}>What it shows</label>
            <textarea id={`st-${i}`} className="in" rows={3} maxLength={200} value={p.shows} disabled={!!busy} onChange={(e) => change(p.id, { shows: e.target.value })} />
            <div className="ai-acts"><button className="bt" disabled={!!busy || p.shows.trim().length < 3} onClick={() => run('draw', () => draw(s.id, p))}>{p.made ? 'Make another' : 'Make it'}</button>
              <button className="bt" disabled={!!busy} onClick={() => run('drop', async () => { await api(`/admin/stories/${s.id}/pictures/${p.id}`, { method: 'DELETE' }); await load(s.id); })}>Remove</button></div>
          </li>)}</ul>}
          {(n > 0 || row.state === 'gone') && !ask && <div className="ai-acts">{n > 0 && s?.state !== 'approved' && <button className="lnk" disabled={!!busy} onClick={() => setAsk('make')}>Start over with new scenes</button>}<button className="lnk" disabled={!!busy} onClick={() => setAsk('delete')}>Delete all its pictures</button></div>}
        </>}
      </section>
    </div>
    {seen && s && <Preview s={s} onClose={() => setSeen(false)} />}
  </>;
}

/** How the pictures change with the words, as in the app but without a voice: the words turn by themselves. */
function Preview({ s, onClose }: { s: Story; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [i, setI] = useState(0), [on, setOn] = useState(true);
  const pics = s.pictures.filter((p) => p.made), now = pics.filter((p) => p.at <= i).at(-1) ?? pics[0], last = i + 1 >= s.lines.length;
  useEffect(() => { box.current?.showModal(); }, []);
  useEffect(() => { if (!on || last) return; const t = window.setTimeout(() => setI(i + 1), 2100 + s.lines[i]!.split(' ').length * 370); return () => window.clearTimeout(t); }, [i, on, last, s]);
  return <dialog ref={box} className="st-see" aria-label={`Preview of ${s.title}`} onClose={onClose}>
    {pics.map((p) => <img key={p.id} src={src(s.id, p)} alt="" className={p === now ? 'on' : ''} />)}
    <p>{s.lines[i]}</p>
    <div className="ai-acts"><button className="bt" disabled={!i} onClick={() => setI(i - 1)}>Back</button><button className="bt fill" disabled={last} onClick={() => setOn(!on)}>{on ? 'Pause' : 'Carry on'}</button><button className="bt" disabled={last} onClick={() => setI(i + 1)}>Next</button><button className="bt" onClick={() => setI(pics.find((p) => p.at > i)?.at ?? 0)}>Next picture</button><button className="bt" onClick={() => box.current?.close()}>Close</button></div>
  </dialog>;
}
