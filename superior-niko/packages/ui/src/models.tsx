// Choosing an AI model from the service's own list, the same way everywhere a model is set (Engine, Voice, Knowledge, Admin).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from './index';

/** Where to read the list: a key (typed, or saved with its id), or the person's own server (`server`). */
export interface ModelAsk { for: 'brain' | 'image' | 'hear' | 'voice' | 'search'; id?: string; server?: boolean; /** An address they entered: its models may have any name. */ own?: boolean; provider?: string; baseUrl?: string; apiKey?: string; accessId?: string; accessSecret?: string }
export interface ModelList { list: string[]; err: string; busy: boolean }
const https = (u?: string) => /^https:\/\/[^/]+\.[^/]/i.test((u ?? '').trim());
/** Whether Niko can read this service's list. The others keep the short list that comes with Niko. */
const listed = (a: ModelAsk) => (a.provider ?? 'openai') === 'openai' || a.for === 'brain' || (a.for === 'image' && ['google', 'fal', 'replicate'].includes(a.provider!));
const canAsk = (a: ModelAsk) => a.for === 'search' || (a.server ? https(a.baseUrl) && !a.accessId?.trim() === !a.accessSecret?.trim()
  : !!(a.apiKey?.trim() || a.id) && listed(a) && ((a.for === 'image' && a.provider !== 'openai') || https(a.baseUrl)));

/** The model lists on a page, by field. The same question isn't asked twice unless `again`; an older answer never replaces a newer one. */
export function useModels(path = '/engine/models') {
  const [lists, setLists] = useState<Record<string, ModelList>>({});
  const asked = useRef<Record<string, string>>({});
  const forget = (k: string) => { delete asked.current[k]; setLists(({ [k]: _, ...m }) => m); };
  const ask = async (k: string, a: ModelAsk, again = false) => {
    if (!canAsk(a)) return;
    const q = JSON.stringify(a);
    if (!again && asked.current[k] === q) return;
    asked.current[k] = q;
    const show = (x: ModelList) => { if (asked.current[k] === q) setLists((m) => ({ ...m, [k]: x })); };
    show({ list: lists[k]?.list ?? [], err: '', busy: true });
    try { show({ list: (await api<{ models: string[] }>(path, { body: a })).models, err: '', busy: false }); }
    catch (x: any) { show({ list: [], err: x.message, busy: false }); }
  };
  return { lists, ask, forget };
}
/** Whether a change to a field was a paste: a pasted key is whole, so its models can be listed at once. */
export const wasPasted = (e: FormEvent) => (e.nativeEvent as InputEvent).inputType === 'insertFromPaste';

const TYPE = '\u0000type';
/** The maker's part of a name such as "mistralai/mistral-small", to group a long list by. */
const maker = (id: string) => (id.includes('/') ? id.slice(0, id.indexOf('/')) : 'Others');
function Options({ ids }: { ids: string[] }) {
  const one = (m: string) => <option key={m} value={m}>{m}</option>;
  const makers = [...new Set(ids.map(maker))];
  if (ids.length < 13 || makers.length < 2) return <>{ids.map(one)}</>;
  return <>{makers.map((g) => <optgroup key={g} label={g}>{ids.filter((m) => maker(m) === g).map(one)}</optgroup>)}</>;
}

/** The model field: a list to choose from. Typing a name is there only for a service that gives no list, or a name missing from it.
 *  `known`: models that come with Niko, listed first. `auto`: what an empty choice means, where the model is optional. */
export function ModelPick({ label, value, onChange, got, ask, known = [], auto, wait = 'Paste the key to see its models', disabled }: {
  label: string; value: string; onChange: (v: string) => void; got?: ModelList; ask: (again?: boolean) => void; known?: string[]; auto?: string; wait?: string; disabled?: boolean;
}) {
  const [typing, setTyping] = useState(false);
  // Listed when the field first shows, and again if the last try failed.
  useEffect(() => { ask(!!got?.err); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ids = [...new Set([...known, ...(got?.list ?? [])])], done = !!got && !got.busy;
  if (typing || (done && !ids.length)) return (
    <span className="mpick">
      <input className="in" type="text" aria-label={label} autoFocus={typing} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={200} disabled={disabled} placeholder={auto ?? 'Type the model’s name'} value={value} onChange={(e) => onChange(e.target.value.trim())} />
      {typing && ids.length > 0 && <button type="button" className="bt" onClick={() => setTyping(false)}>Show list</button>}
    </span>
  );
  return (
    <select className="in" aria-label={label} aria-busy={!!got?.busy} disabled={disabled} value={value} onFocus={() => ask()} onChange={(e) => (e.target.value === TYPE ? setTyping(true) : onChange(e.target.value))}>
      {(auto || !value) && <option value="">{got?.busy && !ids.length ? 'Getting the models…' : auto ?? (ids.length ? 'Choose a model' : wait)}</option>}
      {value && !ids.includes(value) && <option value={value}>{done ? `${value} · not in the list` : value}</option>}
      <Options ids={ids} />
      {ids.length > 0 && <option value={TYPE}>Type another name…</option>}
    </select>
  );
}
