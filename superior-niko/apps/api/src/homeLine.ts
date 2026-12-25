// The line between a person's home and Superior Niko. Their irori hub opens it, outwards, with the token from linking
// (routes/home.ts), and keeps it open; nothing ever calls into the home. One object per person holds the line, passes a
// question down it and hands the answer back. It keeps nothing: no question, no answer, no list of what is at home.
import type { Env } from './env';

const WAIT_MS = 8000, MOST = 64_000;
export const LINE_CLOSED = { replaced: 4000, ended: 4001 } as const;
export type LineAnswer = Record<string, any> & { no?: string };

export class HomeLine {
  private readonly waiting = new Map<string, (v: LineAnswer) => void>();
  constructor(private readonly ctx: DurableObjectState) {
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // the hub's own check, answered without waking this
  }
  private line = () => this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN).at(-1);

  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path === '/line') {
      for (const w of this.ctx.getWebSockets()) w.close(LINE_CLOSED.replaced, 'replaced');
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (path === '/end') { for (const w of this.ctx.getWebSockets()) w.close(LINE_CLOSED.ended, 'ended'); return Response.json({ ok: true }); }
    const w = this.line(), id = crypto.randomUUID();
    if (!w) return Response.json({ no: 'offline' });
    const ask = await req.json<object>();
    const answer = await new Promise<LineAnswer>((done) => {
      const t = setTimeout(() => done({ no: 'silent' }), WAIT_MS);
      this.waiting.set(id, (v) => { clearTimeout(t); done(v); });
      try { w.send(JSON.stringify({ ...ask, id })); } catch { clearTimeout(t); done({ no: 'offline' }); }
    });
    this.waiting.delete(id);
    return Response.json(answer);
  }
  webSocketMessage(_: WebSocket, m: string | ArrayBuffer): void {
    if (typeof m !== 'string' || m.length > MOST) return;
    try { const v = JSON.parse(m); this.waiting.get(v?.id)?.(v); } catch { /* not an answer */ }
  }
}

const lineOf = (env: Env, userId: string) => env.HOME_LINE.get(env.HOME_LINE.idFromName(userId));
export const openLine = (env: Env, userId: string, req: Request) => lineOf(env, userId).fetch('https://home-line/line', { headers: req.headers });
export const endLine = (env: Env, userId: string) => lineOf(env, userId).fetch('https://home-line/end').then(() => undefined, () => undefined);
export const askHome = async (env: Env, userId: string, ask: object): Promise<LineAnswer> =>
  lineOf(env, userId).fetch('https://home-line/ask', { method: 'POST', body: JSON.stringify(ask) }).then((r) => r.json<LineAnswer>(), () => ({ no: 'offline' }));
