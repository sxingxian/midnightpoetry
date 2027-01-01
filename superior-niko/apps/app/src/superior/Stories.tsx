// The stories page and the bedtime reader: the newest public stories on sxingxian.com by their own tags, or a new one
// written on any topic, read aloud a few sentences at a time. An admin-approved set of pictures changes behind the words; without one the
// screen is plain and dark.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '@niko/ui';
import { lineReader, useNiko } from '../niko';
import { usePhone } from './Frame';

interface Story { id: string | null; title: string; at: string | null; tags: string[]; url: string }
interface Tale { title: string; by: string; url?: string; wait: string; load: () => Promise<Told> }
/** `pictures`: the approved ones, each with the line it appears at. Often there are none. `sounds`: the site's own recording, line by line. */
interface Told { title: string; lines: string[]; sounds?: (string | null)[]; pictures?: { id: string; at: number }[] }

const day = (s: Story) => (s.at ? new Date(s.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : '');
const about = (s: Story) => [day(s), s.tags.join(', ')].filter(Boolean).join('. ');
/** The words of a topic worth looking for in a title. */
const wordsOf = (t: string) => (t.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter((w) => !/^(the|and|for|with|about|from|some|something|story|stories|bedtime)$/.test(w));
const fits = (s: Story, words: string[]) => { const has = `${s.title} ${s.tags.join(' ')}`.toLowerCase().match(/[\p{L}\d]+/gu) ?? []; return words.some((w) => has.some((h) => h === w || h === `${w}s` || `${h}s` === w)); };
const SHOWN = 8;

export function Stories() {
  const n = useNiko(), phone = usePhone();
  const [params] = useSearchParams(), asked = params.get('about') ?? '';
  const [all, setAll] = useState<Story[] | null>(null);
  const [err, setErr] = useState('');
  const [tag, setTag] = useState('');
  const [topic, setTopic] = useState(asked.slice(0, 80));
  const [more, setMore] = useState(false);
  const [tale, setTale] = useState<Tale | null>(null);
  const load = useCallback(() => { setErr(''); api<{ items: Story[] }>('/superior/stories').then((r) => setAll(r.items)).catch((e) => setErr((e as Error).message)); }, []);
  useEffect(load, [load]);
  // Asked for by voice or in the ask bar. It only fills in the topic: reading and writing start with a tap.
  useEffect(() => { setTopic(asked.slice(0, 80)); setTag(''); }, [asked]);

  const read = (s: Story) => setTale({ title: s.title, by: 'On sxingxian.com', url: s.url, wait: 'Opening the story…', load: async () => { const t = await api<Told>(`/superior/stories/${s.id}`); return { ...t, sounds: t.sounds?.map((x) => x && `/api/superior/stories/sound/${x}`), pictures: t.pictures?.map((p) => ({ ...p, id: `/api/superior/stories/${s.id}/pictures/${p.id}` })) }; } });
  const want = topic.trim();
  const write = (e: FormEvent) => { e.preventDefault(); if (want.length > 1) setTale({ title: '', by: 'Written by Niko, just now', wait: 'Give me a moment. I’m writing it for you…', load: () => api('/superior/stories', { body: { topic: want } }) }); };
  const tags = [...new Set((all ?? []).flatMap((s) => s.tags))], words = wordsOf(want), first = all?.find((s) => s.id);
  const list = (all ?? []).filter((s) => (!tag || s.tags.includes(tag)) && (!words.length || fits(s, words)) && (tag || words.length || asked || s !== first)), shown = more ? list : list.slice(0, SHOWN);
  return (
    <div className="sn-stories">
      {first && !asked && <section className="sn-hero"><div><p>Newest story</p><h3>{first.title}</h3><p className="sn-m sn-s">{about(first)}</p></div><button className="sn-play" onClick={() => read(first)} aria-label={`Read ${first.title} to me`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.500-6.500z" /></svg></button></section>}
      <h3 id="sn-mood">A story about anything</h3>
      <form className="sn-link" onSubmit={write}><input aria-labelledby="sn-mood" value={topic} onChange={(e) => { setTopic(e.target.value); setMore(false); }} maxLength={80} autoComplete="off" placeholder={phone ? 'Any topic' : 'Any topic: trains, the sea, my cat'} /><button className="sn-b sn-p" disabled={want.length < 2}>Write me one</button></form>
      <p className="sn-m sn-s">Niko writes a new story of about two minutes and reads it to you. It isn’t kept.</p>
      <h3 className="sn-gap">On sxingxian.com</h3>
      {tags.length > 0 && <div className="sn-row" role="group" aria-label="Tags on sxingxian.com">{['', ...tags].map((t) => <button key={t} className="sn-b sn-tag" aria-pressed={tag === t} onClick={() => { setTag(t); setMore(false); }}>{t || 'All'}</button>)}</div>}
      {err ? <><p className="err" role="alert">{err}</p><button className="sn-b" onClick={load}>Try again</button></> : !all && <p className="sn-m sn-none" role="status">Getting the stories…</p>}
      {all && !list.length && <p className="sn-m sn-none" role="status">{all.length ? words.length ? `No title among the newest ${all.length} mentions “${want}”. I can write you one.` : 'Nothing else here yet.' : 'No stories yet.'}</p>}
      <ul className="sn-rows">{shown.map((s) => <li key={s.url}><div>{s.title}<small>{about(s)}</small></div>
        {s.id ? <button className="sn-b" onClick={() => read(s)} aria-label={`Read ${s.title} to me`}>Read to me</button> : <a className="sn-b" href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${s.title}`}>Open</a>}</li>)}</ul>
      {list.length > shown.length && <button className="sn-b" onClick={() => setMore(true)}>Show all {list.length}</button>}
      {tale && !n.locked && <Reader tale={tale} onClose={() => setTale(null)} />}
    </div>
  );
}

const Sign = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
/** Without a voice the words turn by themselves, at an easy reading pace. */
const pace = (line: string) => 2100 + line.split(' ').length * 370;

function Reader({ tale, onClose }: { tale: Tale; onClose: () => void }) {
  const n = useNiko(), { reading } = n;
  const box = useRef<HTMLDialogElement>(null), main = useRef<HTMLButtonElement>(null);
  const [story, setStory] = useState<Told | null>(null);
  const [err, setErr] = useState('');
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [aloud, setAloud] = useState(!n.quiet);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState('');
  const [calm, setCalm] = useState(false);
  const [shown, setShown] = useState(true);
  const [bad, setBad] = useState<string[]>([]);
  const voice = useRef<ReturnType<typeof lineReader> | null>(null);
  const idle = useRef(0);
  const lines = story?.lines ?? [], line = lines[i] ?? '', going = !!line && playing && !over;
  const said = (k: number) => ({ text: lines[k]!, sound: story?.sounds?.[k] ?? undefined });
  // The picture for this line, the one before it (fading out) and the next (loading ahead). One that won't load is left out.
  const pics = (story?.pictures ?? []).filter((p) => !bad.includes(p.id)), at = Math.max(0, pics.filter((p) => p.at <= i).length - 1), lit = shown && pics.length > 0;

  useEffect(() => {
    let gone = false;
    box.current?.showModal();
    reading('on');
    voice.current = lineReader(n.me?.engine, n.me?.aiOff ?? []);
    tale.load().then((s) => { if (!gone) setStory(s); }).catch((e) => { if (!gone) setErr((e as Error).message); });
    return () => { gone = true; voice.current?.close(); reading('off'); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // One line at a time: said, or shown for as long as it takes to read. Pausing stops it; carrying on starts the line again.
  useEffect(() => {
    if (!going) return;
    let gone = false;
    const next = () => { if (gone) return; if (i + 1 < lines.length) setI(i + 1); else setOver(true); };
    const t = aloud ? 0 : window.setTimeout(next, pace(line));
    if (aloud) void voice.current!.read(said(i), i + 1 < lines.length ? said(i + 1) : undefined).then((r) => { if (gone) return; if (r === 'none') { setAloud(false); setNote('No voice is available right now, so the words turn by themselves.'); } else next(); });
    return () => { gone = true; window.clearTimeout(t); voice.current?.stop(); };
  }, [going, i, aloud, story]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!story) return;
    reading(going ? 'on' : 'paused');
    // A phone that goes to sleep stops the story, so its screen stays on while one is being read.
    let lock: { release: () => Promise<void> } | undefined, gone = !going;
    if (going) void (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then((l) => { lock = l; if (gone) void l.release(); }).catch(() => undefined);
    return () => { gone = true; void lock?.release().catch(() => undefined); };
  }, [going, !!story]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (over) main.current?.focus(); }, [over]);
  // The controls fade while it reads; any move, touch or key brings them back.
  const wake = () => { setCalm(false); window.clearTimeout(idle.current); if (going) idle.current = window.setTimeout(() => setCalm(true), 3200); };
  useEffect(() => { wake(); return () => window.clearTimeout(idle.current); }, [going]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (to: number) => { setOver(false); if (to >= lines.length) setOver(true); else setI(Math.max(0, to)); };
  const again = () => { setI(0); setOver(false); setPlaying(true); };
  return (
    <dialog ref={box} className={'sn-tale' + (calm ? ' sn-calm' : '') + (lit ? ' sn-lit' : '')} aria-label={story?.title || tale.title || 'Bedtime story'} onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={onClose} onPointerMove={wake} onPointerDown={wake} onFocus={wake}
      onKeyDown={(e) => { wake(); if (!story || over) return; if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); else if (e.key === ' ' && !(e.target as HTMLElement).closest('button, a')) { e.preventDefault(); setPlaying(!playing); } }}>
      {pics.length > 0 && <div className="sn-pics" aria-hidden="true">{pics.map((p, k) => (Math.abs(k - at) < 2 || (over && k === at)) && <img key={p.id} src={p.id} alt="" className={lit && k === at ? 'on' : ''} onError={() => setBad((b) => [...b, p.id])} />)}</div>}
      <div className="sn-tb sn-up"><div><b>{story?.title || tale.title}</b><small>{tale.url ? <a href={tale.url} target="_blank" rel="noopener noreferrer">{tale.by}</a> : tale.by}{pics.length > 0 && <span> · Pictures made with AI</span>}</small></div><button onClick={onClose} aria-label="Close the story"><Sign d="M6 6l12 12M18 6L6 18" /></button></div>
      {note && <p className="sn-tnote" role="status">{note}</p>}
      {err ? <div className="sn-fin"><p role="alert">{err}</p><button className="sn-b sn-p" onClick={onClose}>Close</button></div>
        : !story ? <p className="sn-cap sn-wait" role="status">{tale.wait}</p>
        : over ? <div className="sn-fin"><h2>Goodnight.</h2><div className="sn-row"><button className="sn-b" onClick={again}>Read it again</button><button ref={main} className="sn-b sn-p" onClick={onClose}>Close</button></div></div>
        : <>
          {/* Shown word by word; for a screen reader each line is one piece of text, read when it's asked for. */}
          <p className="sn-cap" key={i}><span className="sn-sr">{line}</span><span aria-hidden="true">{line.split(' ').flatMap((w, k) => [<span key={k} style={{ animationDelay: `${k * 70}ms` }}>{w}</span>, ' '])}</span></p>
          <div className="sn-far" role="progressbar" aria-label="How far through" aria-valuemin={1} aria-valuemax={lines.length} aria-valuenow={i + 1}><i style={{ width: `${((i + 1) / lines.length) * 100}%` }} /></div>
          <div className="sn-tb sn-dn">
            <button aria-pressed={aloud} aria-label="Read aloud" onClick={() => { setNote(''); setAloud(!aloud); }}><Sign d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" /></button>
            {pics.length > 0 && <button aria-pressed={shown} aria-label="Pictures" onClick={() => setShown(!shown)}><Sign d="M4 5h16v14H4zM4 16l5-5 4 4 3-2.500 4 3.500M15.500 9h.01" /></button>}
            <button aria-label="Back a little" disabled={!i} onClick={() => go(i - 1)}><Sign d="M15 6l-6 6 6 6" /></button>
            <button className="sn-main" aria-label={playing ? 'Pause' : 'Carry on'} onClick={() => setPlaying(!playing)}><Sign d={playing ? 'M8 5v14M16 5v14' : 'M8 5.500v13l10.500-6.500z'} /></button>
            <button aria-label="On a little" onClick={() => go(i + 1)}><Sign d="M9 6l6 6-6 6" /></button>
          </div>
        </>}
    </dialog>
  );
}
