// Voice API keys: any number of keys for OpenAI (or any OpenAI-compatible speech API), ElevenLabs, Google Cloud,
// Microsoft Azure, Deepgram and Cartesia, tried in the order set on the Voice screen. Like the brains, a voice that
// reaches its usage limit, refuses its key or stops answering rests for a while and the next one speaks.
import { and, eq } from 'drizzle-orm';
import { connections, users, type Db } from '@niko/db';
import { MAX_VOICE_KEYS, type BrainRest, type EnginePrefs, type VoiceKeyInfo, type VoiceProvider } from '@niko/shared';
import type { Env } from './env';
import { BrainFail, providerMessage, keyText } from './brains';
import { RestBook, waitFrom } from './rest';
import { seal } from './lib/crypto';
import { credentials, publicHttpsUrl } from './providers';
import { withProvided } from './provided';

/** `accessId` and `accessSecret`: a Cloudflare Access service token, only for the person's own voice server. */
export interface VoiceKey extends VoiceKeyInfo { apiKey: string; accessId?: string; accessSecret?: string }
export const TTS_MAX_BYTES = 8 * 1024 * 1024;
const MIN = 60_000, HOUR = 60 * MIN;
const PROVIDERS: VoiceProvider[] = ['openai', 'elevenlabs', 'google', 'azure', 'deepgram', 'cartesia', 'fishaudio'];
const CARTESIA_VERSION = '2026-03-01';
/** Names that go into a URL or SSML are kept to safe characters. */
const SAFE_VOICE = /^[A-Za-z0-9._:\-/ ()]{1,120}$/;
export const AZURE_REGION = /^[a-z0-9]{2,30}$/;

// ---------------------------------------------------------------- the saved keys
// All of an account's voice keys live in one encrypted record. An ElevenLabs key saved before there could be
// several (the "elevenlabs" connection) is read as key "el1" until the record is next saved.
export async function loadVoiceKeys(env: Env, db: Db, userId: string): Promise<VoiceKey[]> {
  const s = (await credentials(env, db, userId, 'voice-keys').catch(() => null)) as any;
  const keys: VoiceKey[] = (Array.isArray(s?.keys) ? s.keys : []).filter((k: any) => k && typeof k.id === 'string' && typeof k.apiKey === 'string' && PROVIDERS.includes(k.provider)).map((k: any) => ({
    id: k.id, apiKey: k.apiKey, provider: k.provider, label: String(k.label ?? ''), voice: String(k.voice ?? ''), model: String(k.model ?? ''), baseUrl: String(k.baseUrl ?? ''), region: String(k.region ?? ''),
  }));
  if (!s && !keys.some((k) => k.id === 'el1')) {
    const old = (await credentials(env, db, userId, 'elevenlabs').catch(() => null)) as any;
    if (old?.apiKey) keys.unshift({ id: 'el1', provider: 'elevenlabs', apiKey: old.apiKey, voice: String(old.voiceId ?? ''), model: '', baseUrl: '', region: '', label: 'ElevenLabs' });
  }
  return keys.slice(0, MAX_VOICE_KEYS).map((k) => ({ ...k, label: k.label || defaultVoiceLabel(k) }));
}

export async function saveVoiceKeys(env: Env, db: Db, userId: string, keys: VoiceKey[]): Promise<void> {
  // Saving moves an older ElevenLabs key into the record, so the old connection goes.
  await db.delete(connections).where(and(eq(connections.userId, userId), eq(connections.provider, 'voice-keys')));
  await db.delete(connections).where(and(eq(connections.userId, userId), eq(connections.provider, 'elevenlabs')));
  if (!keys.length) return;
  const secret = { keys: keys.map(({ id, label, provider, voice, model, baseUrl, region, apiKey }) => ({ id, label, provider, voice, model, baseUrl, region, apiKey })) };
  await db.insert(connections).values({ id: crypto.randomUUID(), userId, provider: 'voice-keys', secretEnc: await seal(env.ENCRYPTION_KEY, secret), meta: { label: `${keys.length} voice key${keys.length === 1 ? '' : 's'}` } });
}

export const voiceKeyInfo = (k: VoiceKey & { provided?: boolean }): VoiceKeyInfo => ({ id: k.id, label: k.label, provider: k.provider, voice: k.voice, model: k.model, baseUrl: k.baseUrl, region: k.region, ...(k.provided ? { provided: true } : {}) });
/** This person's own keys with the ones the admin provides added (for using and listing, never for saving). */
export async function voiceKeys(env: Env, db: Db, user: { id: string; provided?: unknown }): Promise<(VoiceKey & { provided?: boolean })[]> {
  return withProvided<VoiceKey>(env, db, user, 'voice', await loadVoiceKeys(env, db, user.id));
}
export function defaultVoiceLabel(k: { provider: VoiceProvider; baseUrl: string }): string {
  if (k.provider !== 'openai') return { elevenlabs: 'ElevenLabs', google: 'Google Cloud', azure: 'Microsoft Azure', deepgram: 'Deepgram', cartesia: 'Cartesia', fishaudio: 'Fish Audio' }[k.provider];
  try { const h = new URL(k.baseUrl).hostname.replace(/^api\./, ''); return h === 'openai.com' ? 'OpenAI' : h === 'groq.com' ? 'Groq' : h; } catch { return 'OpenAI-compatible'; }
}

/** A voice key from the screen: its settings, checked and trimmed. */
export function voiceKeyFrom(b: any): Omit<VoiceKey, 'id' | 'apiKey' | 'label'> & { label: string; apiKey: string } {
  const provider = (['openai', 'elevenlabs', 'google', 'azure', 'deepgram', 'cartesia', 'fishaudio'] as const).find((p) => p === b?.provider) ?? 'openai';
  return { provider, label: keyText(b?.label, 40), voice: keyText(b?.voice, 120), model: keyText(b?.model, 100), baseUrl: provider === 'openai' ? keyText(b?.baseUrl, 500) : '', region: provider === 'azure' ? keyText(b?.region, 30).toLowerCase() : '', apiKey: keyText(b?.apiKey, 4000) };
}
/** Checks a key's settings before it is saved or used. Returns a message for the person, or null. */
export function voiceKeyProblem(k: Pick<VoiceKey, 'provider' | 'voice' | 'baseUrl' | 'region'>): string | null {
  if (!PROVIDERS.includes(k.provider)) return 'Choose a voice service.';
  if (k.provider === 'openai' && !publicHttpsUrl(k.baseUrl)) return 'The base URL must be a public https address.';
  if (k.provider === 'azure' && !AZURE_REGION.test(k.region)) return 'Add the region of your Azure Speech resource, such as eastus or southeastasia.';
  if (k.voice && !SAFE_VOICE.test(k.voice)) return 'That voice name has characters a voice name can’t have.';
  if (k.provider !== 'openai' && k.provider !== 'fishaudio' && !k.voice) return 'Choose a voice.';
  if (k.provider === 'fishaudio' && k.voice && !/^[a-f0-9]{16,64}$/i.test(k.voice)) return 'A Fish Audio voice is its id: the 32 letters and digits at the end of the voice’s fish.audio address.';
  return null;
}

// ---------------------------------------------------------------- speaking
/** What is wrong with a Cloudflare Access service token, or null. Having none is fine. */
export function accessProblem(id: string, secret: string): string | null {
  if (!id && !secret) return null;
  if (!id || !secret) return 'Cloudflare Access needs both the client ID and the client secret.';
  return /^[\x21-\x7e]{3,128}$/.test(id) && /^[\x21-\x7e]{8,256}$/.test(secret) ? null : 'That Cloudflare Access token isn’t valid.';
}
const accessStopped = () => new BrainFail('cloudflare access', 'refused', 30 * MIN, 'Cloudflare Access stopped Niko. Check the service token under “Behind Cloudflare Access”, and that your Access application has a Service Auth policy for it.');
async function fail(res: Response): Promise<BrainFail> {
  const body = (await res.text().catch(() => '')).slice(0, 2000);
  const text = body.toLowerCase();
  if ((res.status === 401 || res.status === 403) && /cloudflareaccess|cf-access|cloudflare access/.test(text)) return accessStopped();
  const detail = providerMessage(body);
  const wait = waitFrom(body, res.headers.get('retry-after'));
  const quota = /quota|credit|limit|billing|insufficient|exceeded|payment|character/.test(text);
  // ElevenLabs' free plan refuses cloud servers: nothing changes that until the plan does.
  if (/detected_unusual_activity|unusual activity|free tier usage disabled/.test(text)) return new BrainFail('elevenlabs free plan', 'refused', 6 * HOUR, 'ElevenLabs’ free plan refuses requests from cloud servers such as Niko’s; a paid plan works.');
  if (res.status === 402 || (quota && [400, 403, 429].includes(res.status))) return new BrainFail(`limit ${res.status}`, 'limit', wait || HOUR, detail);
  if (res.status === 429) return new BrainFail(`rate ${res.status}`, 'limit', wait || MIN, detail);
  if (res.status === 401 || res.status === 403) return new BrainFail(`refused ${res.status}`, 'refused', 6 * HOUR, detail);
  if (res.status === 400 || res.status === 404 || res.status === 422) return new BrainFail(`rejected ${res.status}`, 'refused', 30 * MIN, detail);
  return new BrainFail(`down ${res.status}`, 'down', wait || MIN, detail);
}

/** The app stopped waiting for this voice: not the voice's fault, so it isn't skipped or counted. */
export class Gone extends Error { constructor() { super('the app stopped waiting'); } }
async function call(url: string, init: RequestInit): Promise<Response> {
  try {
    // Redirects are not followed, so an address cannot bounce the request (and the key) somewhere else.
    // Also stops when the app gives up on this voice (it then asks the next one), so two voices never make one line.
    const signal = init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000);
    return await fetch(url, { ...init, redirect: 'manual', signal });
  } catch (e) {
    if (init.signal?.aborted) throw new Gone();
    throw new BrainFail('unreachable', 'down', MIN, (e as Error)?.name === 'TimeoutError' ? 'It took longer than 20 seconds to answer.' : 'Its address could not be reached.');
  }
}

/** Where an OpenAI-compatible server keeps its speech endpoints: …/v1/audio, whichever way its address was typed. */
const audioRoot = (baseUrl: string) => { const root = publicHttpsUrl(baseUrl)!.toString().replace(/\/+$/, '').replace(/\/audio\/speech$/, ''); return /\/v1$/.test(root) ? `${root}/audio` : `${root}/v1/audio`; };
const accessHeaders = (k: VoiceKey): Record<string, string> => (k.accessId && k.accessSecret ? { 'cf-access-client-id': k.accessId, 'cf-access-client-secret': k.accessSecret } : {});

/** Only an answer that worked: a redirect (also Cloudflare Access's sign-in page) and an error are turned into why. */
async function worked(res: Response): Promise<void> {
  if (res.status >= 300 && res.status < 400 && /^https:\/\/[^/]+\.cloudflareaccess\.com\//i.test(res.headers.get('location') ?? '')) throw accessStopped();
  if (res.status >= 300 && res.status < 400) throw new BrainFail('redirect', 'refused', 30 * MIN, 'It tried to redirect the request. Use its final https address.');
  if (!res.ok) throw await fail(res);
}
async function audioOf(res: Response): Promise<{ bytes: Uint8Array; type: string }> {
  await worked(res);
  const type = res.headers.get('content-type') ?? '';
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > TTS_MAX_BYTES) throw new BrainFail('too big', 'down', MIN, 'It sent back more audio than expected.');
  if (/json/.test(type)) {
    // Google answers with JSON holding the audio as base64.
    const j = JSON.parse(new TextDecoder().decode(bytes));
    const b64 = String(j?.audioContent ?? '');
    if (!b64) throw new BrainFail('no audio', 'down', MIN, 'It answered without audio.');
    const bin = atob(b64); const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return { bytes: out, type: 'audio/mpeg' };
  }
  if (!/^audio\//.test(type) && !/octet-stream/.test(type)) throw new BrainFail('not audio', 'refused', 30 * MIN, 'It did not send audio back. Check the address and model.');
  if (!bytes.length) throw new BrainFail('empty', 'down', MIN, 'It sent back no audio.');
  return { bytes, type: /^audio\//.test(type) ? type : 'audio/mpeg' };
}

const xml = (s: string) => s.replace(/[<>&'"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[ch]!);

/** One line of speech from one voice key. */
export async function speakWithKey(k: VoiceKey, text: string, signal?: AbortSignal): Promise<{ bytes: Uint8Array; type: string }> {
  const problem = voiceKeyProblem(k);
  if (problem) throw new BrainFail('settings', 'refused', 30 * MIN, problem);
  if (k.provider === 'openai') {
    return audioOf(await call(`${audioRoot(k.baseUrl)}/speech`, { signal, method: 'POST', headers: { authorization: `Bearer ${k.apiKey}`, 'content-type': 'application/json', accept: 'audio/mpeg', ...accessHeaders(k) },
      body: JSON.stringify({ model: k.model || 'gpt-4o-mini-tts', voice: k.voice || 'alloy', input: text, response_format: 'mp3' }) }));
  }
  if (k.provider === 'elevenlabs') {
    return audioOf(await call(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(k.voice)}/stream`, { signal,
      method: 'POST', headers: { 'xi-api-key': k.apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: k.model || 'eleven_flash_v2_5' }) }));
  }
  if (k.provider === 'google') {
    const lang = k.voice.split('-').slice(0, 2).join('-') || 'en-US';
    return audioOf(await call(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(k.apiKey)}`, { signal,
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: { text }, voice: { languageCode: lang, name: k.voice }, audioConfig: { audioEncoding: 'MP3' } }) }));
  }
  if (k.provider === 'azure') {
    const lang = k.voice.split('-').slice(0, 2).join('-') || 'en-US';
    return audioOf(await call(`https://${k.region}.tts.speech.microsoft.com/cognitiveservices/v1`, { signal,
      method: 'POST', headers: { 'ocp-apim-subscription-key': k.apiKey, 'content-type': 'application/ssml+xml', 'x-microsoft-outputformat': 'audio-24khz-48kbitrate-mono-mp3', 'user-agent': 'niko' },
      body: `<speak version='1.0' xml:lang='${xml(lang)}'><voice name='${xml(k.voice)}'>${xml(text)}</voice></speak>` }));
  }
  if (k.provider === 'deepgram') {
    return audioOf(await call(`https://api.deepgram.com/v1/speak?model=${encodeURIComponent(k.voice)}&encoding=mp3`, { signal,
      method: 'POST', headers: { authorization: `Token ${k.apiKey}`, 'content-type': 'application/json' }, body: JSON.stringify({ text }) }));
  }
  if (k.provider === 'fishaudio') {
    // The model goes in a header; reference_id picks the voice (left out, Fish Audio uses its default voice).
    return audioOf(await call('https://api.fish.audio/v1/tts', { signal,
      method: 'POST', headers: { authorization: `Bearer ${k.apiKey}`, 'content-type': 'application/json', model: k.model || 's2-pro' },
      body: JSON.stringify({ text, ...(k.voice ? { reference_id: k.voice } : {}), format: 'mp3', mp3_bitrate: 128, latency: 'normal' }) }));
  }
  return audioOf(await call('https://api.cartesia.ai/tts/bytes', { signal,
    method: 'POST', headers: { authorization: `Bearer ${k.apiKey}`, 'cartesia-version': CARTESIA_VERSION, 'content-type': 'application/json' },
    body: JSON.stringify({ model_id: k.model || 'sonic-3.5', transcript: text, voice: { mode: 'id', id: k.voice }, output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 } }) }));
}

/** The voices a key can use, from the service's own list where it has one. */
export async function listVoices(k: VoiceKey): Promise<{ id: string; name: string }[]> {
  const clean = (list: { id: string; name: string }[]) => list.filter((v) => v.id && SAFE_VOICE.test(v.id)).slice(0, 400);
  const json = async (res: Response) => { if (!res.ok) throw await fail(res); return res.json() as Promise<any>; };
  if (k.provider === 'elevenlabs') {
    const j = await json(await call('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': k.apiKey, accept: 'application/json' } }));
    return clean((j?.voices ?? []).map((v: any) => ({ id: String(v.voice_id), name: `${String(v.name ?? 'Voice').slice(0, 60)}${v.category === 'cloned' || v.category === 'professional' ? ' · your cloned voice' : ''}` })));
  }
  if (k.provider === 'google') {
    const j = await json(await call(`https://texttospeech.googleapis.com/v1/voices?key=${encodeURIComponent(k.apiKey)}`, {}));
    const list = (j?.voices ?? []).map((v: any) => ({ id: String(v.name), name: `${v.name} · ${String(v.ssmlGender ?? '').toLowerCase()}` }));
    return clean(list.sort((a: any, b: any) => Number(!a.id.startsWith('en-')) - Number(!b.id.startsWith('en-')) || a.id.localeCompare(b.id)));
  }
  if (k.provider === 'azure') {
    if (!AZURE_REGION.test(k.region)) throw new BrainFail('region', 'refused', 0, 'Add the region of your Azure Speech resource first.');
    const j = await json(await call(`https://${k.region}.tts.speech.microsoft.com/cognitiveservices/voices/list`, { headers: { 'ocp-apim-subscription-key': k.apiKey } }));
    const list = (Array.isArray(j) ? j : []).map((v: any) => ({ id: String(v.ShortName), name: `${v.DisplayName ?? v.ShortName} · ${v.LocaleName ?? v.Locale ?? ''}` }));
    return clean(list.sort((a: any, b: any) => Number(!a.id.startsWith('en-')) - Number(!b.id.startsWith('en-')) || a.id.localeCompare(b.id)));
  }
  if (k.provider === 'cartesia') {
    const j = await json(await call('https://api.cartesia.ai/voices?limit=100', { headers: { authorization: `Bearer ${k.apiKey}`, 'cartesia-version': CARTESIA_VERSION } }));
    return clean((Array.isArray(j) ? j : j?.data ?? []).map((v: any) => ({ id: String(v.id), name: `${String(v.name ?? 'Voice').slice(0, 60)}${v.language ? ` · ${v.language}` : ''}` })));
  }
  if (k.provider === 'fishaudio') {
    // The account's own voices first; with none, the most used public voices.
    const read = async (q: string) => (await json(await call(`https://api.fish.audio/model?${q}`, { headers: { authorization: `Bearer ${k.apiKey}` } })))?.items ?? [];
    let items: any[] = await read('self=true&page_size=50');
    const mine = items.length > 0;
    if (!mine) items = await read('page_size=30&sort_by=task_count');
    return clean(items.map((v: any) => ({ id: String(v._id ?? v.id ?? ''), name: `${String(v.title ?? 'Voice').slice(0, 60)}${mine ? ' · your voice' : ''}${Array.isArray(v.languages) && v.languages.length ? ` · ${v.languages.slice(0, 2).join(', ')}` : ''}` })));
  }
  return []; // OpenAI and Deepgram have fixed lists, shown by the screen; other OpenAI-compatible services take a name.
}

// ---------------------------------------------------------------- rests
/** Notes that a voice failed (so it is skipped until its rest is over) or spoke (which ends its rest). */
export async function noteVoice(db: Db, user: { id: string; engine: unknown }, entry: string, f: BrainFail | null): Promise<BrainRest | null> {
  // Read fresh and saved as voiceRest alone, so it never undoes other settings; failing again soon waits longer.
  const book = await RestBook.open(db, user, 'voiceRest');
  const mine = f ? book.failed(entry, f) : (book.worked(entry), null);
  await book.save();
  return mine ? { until: mine.until, why: mine.why } : null;
}

// ---------------------------------------------------------------- the person's own voice server
const KOKORO_FROM: Record<string, string> = { a: 'American', b: 'British', e: 'Spanish', f: 'French', h: 'Hindi', i: 'Italian', j: 'Japanese', p: 'Brazilian', z: 'Chinese' };
/** Kokoro names a voice by where it is from, then f or m: "af_nicole" is shown as "Nicole · American woman". */
const kokoroName = (id: string) => { const m = /^([abefhijpz])([fm])_([a-z])([a-z0-9]*)$/.exec(id); return m ? `${m[3]!.toUpperCase()}${m[4]} · ${KOKORO_FROM[m[1]!]} ${m[2] === 'f' ? 'woman' : 'man'}` : id; };
const MAX_LIST = 1024 * 1024;
/** The voices on the person's own server (Kokoro-FastAPI and others answer at /v1/audio/voices), English ones first, and the
 *  one it uses by itself. Empty when the server has no such list: the person then types a name. */
export async function serverVoices(k: VoiceKey): Promise<{ voices: { id: string; name: string }[]; first: string }> {
  const problem = voiceKeyProblem(k);
  if (problem) throw new BrainFail('settings', 'refused', 0, problem);
  const res = await call(`${audioRoot(k.baseUrl)}/voices`, { headers: { accept: 'application/json', ...(k.apiKey ? { authorization: `Bearer ${k.apiKey}` } : {}), ...accessHeaders(k) } });
  if (res.status === 404 || res.status === 405) return { voices: [], first: '' };
  await worked(res);
  const text = await res.text();
  let j: any = null;
  try { j = text.length <= MAX_LIST ? JSON.parse(text) : null; } catch { /* not a list */ }
  const raw: unknown[] = Array.isArray(j) ? j : Array.isArray(j?.voices) ? j.voices : Array.isArray(j?.data) ? j.data : [];
  const ids = [...new Map(raw.slice(0, 1000).map((v: any) => {
    const id = String((typeof v === 'string' ? v : v?.id ?? v?.voice_id ?? v?.name) ?? ''), name = typeof v?.name === 'string' && v.name !== id ? v.name.slice(0, 80) : kokoroName(id);
    return [id, { id, name }] as const;
  })).values()].filter((v) => SAFE_VOICE.test(v.id)).slice(0, 400);
  const english = (id: string) => Number(/^[c-z][fm]_/.test(id));
  const voices = ids.sort((a, b) => english(a.id) - english(b.id)), own = String(j?.default_voice ?? '');
  return { voices, first: voices.find((v) => v.id === own)?.id ?? voices[0]?.id ?? '' };
}
