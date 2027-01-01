/* eslint-disable */
// Superior Niko's orbit, drawn with plain WebGL (no library). Only Niko, the rings and light: no app icons. Each app is a fixed
// point of light on a ring, so a beam always leaves Niko for the same place, and its name shows only while it is in use.
import { lightOver } from './fx.js';
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const R = 3.7, CORE = 1.36, D = 13, TAU = Math.PI * 2;
const MODES = ['idle', 'listening', 'thinking', 'speaking'];
export const HEAD = '#version 300 es\nprecision highp float;';
export const NOISE = `float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
export const QUAD_V = `${HEAD}in vec2 a;out vec2 v;uniform vec2 c,s,res;uniform float k;void main(){v=a*k;vec2 p=c+a*k*s;gl_Position=vec4(p.x/res.x*2.-1.,1.-p.y/res.y*2.,0,1);}`;
const BG_F = `${HEAD}in vec2 v;out vec4 o;uniform vec2 res,cc;uniform float cr,dpr;uniform vec3 tint;uniform float ta,e;
void main(){vec2 p=vec2(gl_FragCoord.x,res.y*dpr-gl_FragCoord.y)/dpr;float d=length((p-cc)/vec2(1.35,1.))/cr;
vec3 cool=mix(vec3(.12,.19,.46),tint*.42,ta),warm=mix(vec3(.30,.12,.26),tint*.22,ta);
vec3 c=vec3(.012,.012,.02)+cool*.62*exp(-d*.62)*(1.+e*.5)+warm*.32*exp(-length(p-cc-vec2(-cr*2.6,cr*1.7))/cr*.62)+cool*.2*exp(-length(p-cc-vec2(cr*3.,-cr*1.4))/cr*.7);
c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/160.;o=vec4(c,1);}`;
// `rest`: as the standby screen draws it (rest.js), with a calmer light, and able to go dark but for one lit edge.
export const coreF = (rest) => `${HEAD}in vec2 v;out vec4 o;uniform float ${rest ? 'ec,dm,bd0,' : ''}t,lv,wI,wL,wT,wS,ta,px,dial;uniform vec3 tint;uniform vec2 eye;${NOISE}
// Ice, violet, rose and peach, round and round; tinted by the app in use.
vec3 pal(float x){x=fract(x)*4.;float f=fract(x);f=f*f*(3.-2.*f);vec3 A=vec3(.40,.82,1.),B=vec3(.47,.42,1.),C=vec3(1.,.47,.79),E=vec3(1.,.73,.52);
vec3 c=x<1.?mix(A,B,f):x<2.?mix(B,C,f):x<3.?mix(C,E,f):mix(E,A,f);return mix(c,mix(tint,c,.28)*1.05,ta*.85);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float line(float d,float w){return smoothstep(w+px,w-px*.2,abs(d));}
void main(){float r=length(v),an=atan(v.y,v.x);vec2 dir=v/max(r,1e-4);
float wob=(n(vec3(dir*1.7,t*1.3))-.5)*(.16*lv*wS+.06*wL*lv+.012)+(n(vec3(dir*4.,t*2.6))-.5)*.07*lv*wS;
float Rr=1.+wob-.07*wT+.012*sin(t*.9)*wI;vec3 c=vec3(0);float al=0.;
if(r<Rr+px){float z=sqrt(max(0.,1.-r*r/(Rr*Rr)));vec3 N=vec3(v/Rr,z);float sp=.5+wT*1.1+wS*.35;
 for(int i=0;i<4;i++){float f=float(i),dp=1.-.2*f;vec3 p=N*dp;p.z=mix(p.z,-p.z,step(2.5,f));p.xz*=rot(t*.16*sp*(1.+f*.35)+f);p.xy*=rot(t*.07*sp-f*.7);
  vec3 q=p*1.45+vec3(0,t*.07*sp,f*3.);vec3 w=vec3(n(q*1.3+7.),n(q*1.3+19.),n(q*1.3+31.))-.5;q+=w*(1.5+.7*wT);
  float g=1.-abs(2.*n(q*1.7)-1.);float th=pow(g,15.)*1.15+pow(g,4.)*.13;
  c+=pal(p.y*.32+f*.17+w.x*.7+t*.02)*th*(1.05-.2*f)*(1.+.7*lv*(wS+wL));}
 float fr=pow(1.-z,2.4);c+=pal(z*.95+an*.16+n(N*2.+t*.1)*.5+t*.03)*fr*1.25;c+=pal(.55+an*.1)*pow(1.-z,9.)*.9;
 c+=mix(vec3(.75,.88,1.),tint,ta*.5)*exp(-r*r*5.)*(.16+.34*lv*wS+.26*wT);
 float s1=max(dot(N,normalize(vec3(-.42+eye.x*.5,.56-eye.y*.4,.62))),0.),s2=max(dot(N,normalize(vec3(.6,-.66,.45))),0.);c+=vec3(1.)*pow(s1,90.)*.85+pal(.2)*pow(s1,9.)*.13+pal(.7)*pow(s2,16.)*.2;
 if(wL>.01){float rp=pow(.5+.5*sin(r*17.+t*6.),8.);c+=pal(r*.5)*rp*wL*(.18+.6*lv)*(1.-r*.5);}
 ${rest ? `vec2 bv=vec2(cos(bd0),sin(bd0));float lim=max(dot(dir,bv),0.);c*=1.-.45*dm*(1.-smoothstep(-.9,.9,N.y));
 vec3 e0=pal(an*.16+t*.03)*(pow(1.-z,7.)*.9)*(.10+1.5*pow(lim,3.))+vec3(.95,.97,1.)*pow(1.-z,16.)*pow(lim,8.)*2.2;c=mix(c,e0,ec);` : ''}
 al=smoothstep(Rr+px,Rr-px,r)*${rest ? 'mix(.62+.36*fr,1.,ec)' : '(.62+.36*fr)'};c*=smoothstep(Rr+px,Rr-px,r);}
float od=max(0.,r-Rr);vec3 gl=pal(an*.16+t*.03)*exp(-od*5.2)*(.24+.3*lv*wS+.12*wT+.1*wL*lv)*step(Rr-.02,r)${rest ? '*(1.-ec*.9)' : ''};c+=gl;
if(wS>.01&&r>Rr){float e=pow(.5+.5*sin(r*11.-t*7.),14.)*exp(-od*2.6);c+=pal(r*.4)*e*wS*lv*.55;}
${rest ? 'vec3 keep=c;' : 'if(dial<.5){c=1.-exp(-c*1.35);o=vec4(c*smoothstep(1.9,1.5,r),al);return;}'}
float A=an+t*.05*(1.+3.*wT),tk=abs(fract(A*120./6.2832)-.5)*2.,mt=.5+.5*sin(A*17.+t*7.)*sin(A*5.-t*3.);float ln=.022+(.1*wL+.075*wS)*lv*mt;
float bd=smoothstep(px,-px,abs(r-1.36-ln*.5)-ln*.5);float hd=wT*exp(-mod(t*2.4-an,6.2832)*1.6);
c+=pal(an*.16)*bd*smoothstep(.34,.2,tk)*(.34+.8*(wL+wS)*lv+hd);
float sg=fract(an/6.2832*3.-t*.018*(1.+5.*wT));c+=pal(an*.16+.3)*line(r-1.53,px*.6)*smoothstep(0.,.02,sg)*smoothstep(.36,.3,sg)*(.55+hd);
c+=vec3(.7,.8,1.)*line(r-1.27,px*.45)*.12;
${rest ? 'c=mix(keep,c,dial);c=1.-exp(-c*1.35);o=vec4(c*smoothstep(2.28,1.6,r),al);' : 'c=1.-exp(-c*1.35);o=vec4(c,al);'}}`;
export const LINE_V = `${HEAD}in vec2 p;in float s;in vec4 q;out float u;out vec4 c;uniform vec2 res;void main(){u=s;c=q;gl_Position=vec4(p.x/res.x*2.-1.,1.-p.y/res.y*2.,0,1);}`;
export const LINE_F = `${HEAD}in float u;in vec4 c;out vec4 o;void main(){float g=exp(-u*u*34.)+exp(-u*u*4.)*.2*c.a;o=vec4(c.rgb*g*c.a,0);}`;
const DUST_V = `${HEAD}in vec4 p;out float b;uniform vec2 res,cc,par;uniform float t,sc,dpr;void main(){float z=p.z,f=${D}./(${D}.-z);vec2 q=p.xy+vec2(sin(t*.05+p.w*9.),cos(t*.04+p.w*7.))*.12+par*z*.12;vec2 s=cc+vec2(q.x,-q.y)*sc*f;
b=(.25+.75*pow(.5+.5*sin(t*(.4+p.w)+p.w*40.),3.))*clamp(f*.8,.2,1.);gl_PointSize=(1.+1.7*p.w*f)*dpr;gl_Position=vec4(s.x/res.x*2.-1.,1.-s.y/res.y*2.,0,1);}`;
const DUST_F = `${HEAD}in float b;out vec4 o;void main(){float d=length(gl_PointCoord-.5);o=vec4(vec3(.74,.84,1.)*smoothstep(.5,.1,d)*b*.55,0);}`;

// Fixed places for n apps on ring 0 (ring 1 is the mirror image): as far from each other and from the core as they can be.
function places(n, tilt, pit) {
  const pt = (t, side) => { const x = Math.cos(t) * R, z = Math.sin(t) * R, X = x * Math.cos(tilt), y = x * Math.sin(tilt), Y = y * Math.cos(pit) - z * Math.sin(pit), Z = z * Math.cos(pit) + y * Math.sin(pit), f = D / (D - Z); return [side * X * f, Y * f]; };
  const th = Array.from({ length: n }, (_, i) => (i + .5) / n * TAU);
  const cost = () => { const q = th.flatMap((t) => [pt(t, 1), pt(t, -1)]); let e = 0; for (let i = 0; i < q.length; i++) { e += (2.05 / Math.hypot(...q[i])) ** 14; for (let j = 0; j < i; j++) e += .5 / Math.max(.05, Math.hypot(q[i][0] - q[j][0], (q[i][1] - q[j][1]) * .9)) ** 5; } return e; };
  let best = cost(); for (let st = .5; st > .004; st *= .86) for (let i = 0; i < n; i++) for (const d of [st, -st, st * 2.3, -st * 2.3]) { th[i] += d; const e = cost(); if (e < best) best = e; else th[i] -= d; }
  // Clockwise from the top, so apps of a kind sit together.
  return th.flatMap((t) => [[0, t, ...pt(t, 1)], [1, Math.PI - t, ...pt(t, -1)]]).map(([ring, t, x, y]) => ({ ring, th: t, a: (Math.atan2(x, y) + TAU) % TAU })).sort((p, q) => p.a - q.a);
}
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const mix = (a, b, k) => a + (b - a) * k;

const span = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a))), LAND = (x) => 1 - (1 - x) ** 4;
// Where Niko was last, on this screen or the one before, so the next one carries on from there. With none, the app has just opened.
let left = null, here = 0, hushed = false;
/** Where Niko is on screen now, for the standby screen to take it from there; null when no orbit is up. */
export const where = () => (here ? left : null);
/** The standby screen covers everything: nothing is drawn underneath until it lifts. */
export const hush = (on) => { hushed = on; };

export function createOrbit({ home = () => false, canvas, wires, slot, onLost, onBack, scrollTop = () => 0, sats: showSats = true }) {
  const g = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  let P = null, W = 0, H = 0, dpr = 1, t = 0, flow = 0, last = performance.now(), peek = null, level = 0, mode = 'idle', slow = 0, cap = Math.min(devicePixelRatio || 1, 2);
  const w = { idle: 1, listening: 0, thinking: 0, speaking: 0 }, pos = { x: innerWidth / 2, y: innerHeight * .45, sc: 60, tilt: .5, pit: .43, r: R }, tint = { c: [.6, .8, 1], a: 0, to: [.6, .8, 1], ta: 0 }, ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const sats = [{ id: 'linked-niko', name: 'Niko', hex: '#86d9f2', side: -1 }, { id: 'home-niko', name: 'Niko at home', hex: '#ffcf70', side: 1 }].map((x) => ({ ...x, rgb: rgb(x.hex), on: 0, live: showSats ? 1 : 0, linked: false, away: 0, gone: false }));
  let nodes = [], shape = '', lit = [], links = [], first = true, raf = 0, fly = null, open = 1, vis = 1, flash = 0, FX = null;
  const build = () => {
    const prog = (v, f) => { const p = g.createProgram(); for (const [k, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]]) { const o = g.createShader(k); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); g.attachShader(p, o); } g.linkProgram(p); const u = {}; return { p, u: (n) => u[n] ??= g.getUniformLocation(p, n), a: (n) => g.getAttribLocation(p, n) }; };
    try {
      P = { bg: prog(QUAD_V, BG_F), core: prog(QUAD_V, coreF(false)), line: prog(LINE_V, LINE_F), dust: prog(DUST_V, DUST_F), q: g.createBuffer(), l: g.createBuffer(), d: g.createBuffer() };
      g.bindBuffer(g.ARRAY_BUFFER, P.q); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
      const N = 620, a = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const th = Math.random() * TAU, rr = 1.6 + Math.random() ** .7 * 9; a.set([Math.cos(th) * rr * 1.3, Math.sin(th) * rr * .8, (Math.random() - .5) * 11, Math.random() ** 2], i * 4); }
      g.bindBuffer(g.ARRAY_BUFFER, P.d); g.bufferData(g.ARRAY_BUFFER, a, g.STATIC_DRAW); P.n = N;
    } catch (e) { console.warn(e); P = null; }
  };
  const gone = () => { P = null; canvas.hidden = true; onLost?.(); };
  // Phones take the drawing's memory back while the app is in the background. preventDefault asks for it again; then everything is made anew.
  const lost = (e) => { e.preventDefault(); gone(); }, back = () => { build(); if (P) { canvas.hidden = false; onBack?.(); } };
  if (g) build();
  if (!P) gone();
  canvas.addEventListener('webglcontextlost', lost); canvas.addEventListener('webglcontextrestored', back);
  const move = (e) => { if (e.pointerType === 'mouse') { ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; } };
  addEventListener('pointermove', move);

  // A point on ring 0 or 1 at an angle: where it is on screen, and how near.
  const at = (ring, th) => {
    const x = Math.cos(th) * pos.r, z = Math.sin(th) * pos.r, a = ring ? -pos.tilt : pos.tilt, px = x * Math.cos(a), py = x * Math.sin(a);
    const x1 = px, z1 = z, pit = pos.pit, y2 = py * Math.cos(pit) - z1 * Math.sin(pit), z2 = z1 * Math.cos(pit) + py * Math.sin(pit), f = D / (D - z2);
    return [pos.x + x1 * pos.sc * f, pos.y - y2 * pos.sc * f, z2 / pos.r, f];
  };
  const SEG = 150, buf = new Float32Array((SEG + 1) * 2 * 7);
  function ribbon(ring, front) {
    const L = P.line, mine = nodes.filter((n) => n.ring === ring), ac = tint.c; let k = 0;
    let prev = at(ring, -TAU / SEG);
    for (let i = 0; i <= SEG; i++) {
      const th = i / SEG * TAU, p = at(ring, th), dx = p[0] - prev[0], dy = p[1] - prev[1], m = Math.hypot(dx, dy) || 1, wd = 5 * Math.min(1.2, .5 + pos.sc / 160), nx = -dy / m * wd, ny = dx / m * wd; prev = p;
      const dep = p[2] * .5 + .5, show = front ? Math.max(0, Math.min(1, p[2] * 9 + .5)) : Math.max(0, Math.min(1, .5 - p[2] * 9));
      let b = (.1 + .34 * dep) * show * open, c = [mix(.62, ac[0], tint.a * .7), mix(.76, ac[1], tint.a * .7), mix(1, ac[2], tint.a * .7)];
      for (const n of mine) { const near = Math.abs(((n.th - th) % TAU + TAU * 1.5) % TAU - Math.PI), tail = Math.exp(-near * (9 - 5 * n.on)) * (n.on * 1.4 + .26) * show * open * (.5 + .5 * dep); if (tail > .01) { const q = tail / (b + tail); c = c.map((v, j) => mix(v, n.rgb[j], q)); b += tail; } }
      // Two lights run along each ring, one ring each way.
      for (let j = 0; j < 2; j++) { const dir = ring ? -1 : 1, back = (((flow + j * Math.PI + ring) - dir * th) % TAU + TAU) % TAU, q = Math.exp(-back * 3.4) * 1.05 * show * open * (.4 + .6 * dep); if (q > .01) { const k2 = q / (b + q) * .7; c = c.map((v) => mix(v, 1, k2 * .6)); b += q; } }
      for (const s of [-1, 1]) { buf.set([p[0] + nx * s, p[1] + ny * s, s, c[0], c[1], c[2], Math.min(1.6, b)], k); k += 7; }
    }
    g.bindBuffer(g.ARRAY_BUFFER, P.l); g.bufferData(g.ARRAY_BUFFER, buf, g.DYNAMIC_DRAW); g.useProgram(L.p); g.uniform2f(L.u('res'), W, H);
    for (const [n, c, o] of [['p', 2, 0], ['s', 1, 8], ['q', 4, 12]]) { const a = L.a(n); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, c, g.FLOAT, false, 28, o); }
    g.drawArrays(g.TRIANGLE_STRIP, 0, (SEG + 1) * 2);
  }
  const start = (jump = left && left.home !== home()) => { if (!still) fly = { e: 0, kind: !left ? 'in' : jump ? 'warp' : 'burst', x: left?.x, y: left?.y, sc: left?.sc, cold: first }; };
  const land = (tilt) => { fly = null; open = vis = 1; flash = 0; pos.r = R; pos.tilt = tilt; FX?.clear(); };
  const pop = (x) => { const c = 1.9, y = x - 1; return x <= 0 ? 0 : x >= 1 ? 1 : 1 + (c + 1) * y ** 3 + c * y * y; }, bump = (p, a, b) => Math.sin(Math.PI * span(p, a, b));
  // A shock wave: from the middle of Niko out past the edge of the screen, fading as it goes.
  const wave = (o, p, a, b, size, k) => { const q = span(p, a, b); return q > 0 && q < 1 ? [[o.x, o.y, size * (1 - (1 - q) ** 2.4), k * (1 - q) ** 1.5]] : []; };
  const glow = (o, p, a, b, size, k) => { const q = span(p, a, b); return q > 0 && q < 1 ? [[o.x, o.y, -size * (.5 + .7 * q), k * Math.min(1, q * 7) * (1 - q) ** 1.8]] : []; };
  // Niko on its way. Where it is going is read on every frame, so a page that is still loading can't make it miss.
  function flight(dt, X, Y, S, tilt) {
    const f = fly, far = Math.hypot(X - f.x, Y - f.y) > 60, big = Math.hypot(W, H); f.ms ??= f.kind === 'in' ? 2600 : f.kind === 'warp' ? 1250 : far ? 1300 : 1050; FX = lightOver(); if (!FX) return land(tilt);
    const p = Math.min(1, (f.e += dt * 1000) / f.ms), A = { x: f.x, y: f.y }, B = { x: X, y: Y }, ra = CORE * f.sc, rb = CORE * S; let waves = [], veil = 0, kind = 0;
    if (f.kind === 'in') {
      // The app opens: a galaxy of light falls in, catches fire, and is Niko.
      pos.x = X; pos.y = Y; const v = pop(span(p, .57, .80)); vis = v; pos.sc = S; open = LAND(span(p, .64, .95)); pos.r = R * (.2 + .8 * pop(span(p, .64, .98))); pos.tilt = tilt + 1.5 * (1 - open); flow += dt * 9 * (p > .6 ? 1 - open : 0); flash = bump(p, .5, .9) * 3;
      waves = [...glow(B, p, .50, .84, rb * 1.7, 1.25), ...wave(B, p, .575, .97, big * .8, 1.1), ...wave(B, p, .64, 1, big * .55, .55), ...(p < .6 ? [[X, Y, -rb * (.12 + .5 * p), .9 * p]] : [])];
    } else if (f.kind === 'warp') {
      // To and from Home: Niko rushes at you, everything goes dark but the streaks, and it comes out in its new place.
      kind = 2; const go = p > .5; pos.x = go ? X : f.x; pos.y = go ? Y : f.y; pos.sc = go ? S : f.sc * (1 + 5 * span(p, 0, .24) ** 2.4); vis = go ? pop(span(p, .76, .98)) : 1 - span(p, .14, .24); open = go ? LAND(span(p, .80, 1)) : 1 - span(p, .02, .2); pos.r = R * (go ? .3 + .7 * open : 1); flow += dt * 6 * (1 - open); veil = .94 * (f.cold ? 1 : LAND(span(p, .06, .2))) * (1 - LAND(span(p, .52, .82))); flash = bump(p, .7, 1) * 1.5;
      waves = [...glow(A, p, .08, .4, ra * 1.5, .7), ...glow(B, p, .74, 1, rb * 2.4, 1.2), ...wave(B, p, .77, 1, big * .6, .9)];
    } else {
      // Between pages: Niko bursts, and the pieces stream round to where it goes and close up again.
      kind = 1; const go = p > .45; pos.x = go ? X : f.x; pos.y = go ? Y : f.y; const q = span(p, 0, .07); pos.sc = go ? S : f.sc * (1 - .28 * q); vis = go ? pop(span(p, .74, .94)) : p < .07 ? 1 : 0; open = go ? LAND(span(p, .78, 1)) : 1 - span(p, .05, .16); pos.r = R * (go ? .25 + .75 * pop(span(p, .78, 1)) : 1 + 2.2 * span(p, .05, .16)); pos.tilt = tilt + (go ? 1.2 * (1 - open) : 0); flow += dt * 8 * (1 - open); flash = bump(p, .03, .4) * 2 + bump(p, .7, 1) * 1.4;
      waves = [...glow(A, p, .03, .34, ra * (far ? 1.5 : 2.6), 1.15), ...wave(A, p, .055, .55, big * .95, 1.05), ...glow(B, p, .72, 1, rb * 2.2, .95), ...wave(B, p, .76, 1, big * .34, .8)];
    }
    if (p === 1) { land(tilt); return; }
    FX.draw({ kind, p, a: A, b: B, ra, rb, near: far ? 1 : 0, tint: tint.c, ta: tint.a, waves, veil });
  }
  const quad = (Q, cx, cy, s, k) => { g.useProgram(Q.p); g.bindBuffer(g.ARRAY_BUFFER, P.q); const a = Q.a('a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0); g.uniform2f(Q.u('c'), cx, cy); g.uniform2f(Q.u('s'), s[0], s[1]); g.uniform2f(Q.u('res'), W, H); g.uniform1f(Q.u('k'), k); g.uniform3fv(Q.u('tint'), tint.c); g.uniform1f(Q.u('ta'), tint.a); };
  const voice = () => { const s = Math.max(0, Math.sin(t * 7.3)) ** 2 * (.55 + .45 * Math.sin(t * 1.7)), wd = Math.sin(t * .95) > -.5 ? 1 : .15; return Math.min(1, s * wd + .12); };

  function frame(now) {
    raf = requestAnimationFrame(frame);
    // Leaving the page: its place is gone a moment before stop() runs.
    if (hushed || !slot()) return;
    const raw = (now - last) / 1000, dt = Math.max(0, Math.min(.05, raw)); last = now;
    // On a slow device, draw fewer pixels rather than fewer frames.
    if (raw > .034 && raw < .3) { if (++slow > 45 && cap > .75) { cap = Math.max(.75, cap - .35); slow = 0; } } else slow = Math.max(0, slow - .5);
    if (!still) t += dt;
    if (innerWidth !== W || innerHeight !== H || cap !== dpr) { W = innerWidth; H = innerHeight; dpr = cap; canvas.width = W * dpr; canvas.height = H * dpr; wires.setAttribute('viewBox', `0 0 ${W} ${H}`); }
    const ez = still ? 1 : 1 - Math.exp(-dt * 3.6), b = slot().getBoundingClientRect(), tall = W < 641, tl = tall ? .86 : .5, pt = tall ? .54 : .43;
    if (shape !== `${tall}${nodes.length}`) { shape = `${tall}${nodes.length}`; pos.tilt = tl; pos.pit = pt; places(Math.max(6, Math.ceil(nodes.length / 2)), tl, pt).forEach((p, i) => { if (nodes[i]) Object.assign(nodes[i], p); }); }
    const fit = tall ? Math.min(b.width / 6.1, b.height / 7) : Math.min(b.width / 8, b.height / 5.9), mv = first || fly ? 1 : still ? 1 : 1 - Math.exp(-dt * 7), sy = scrollTop(); if (b.width) {
      // Scrolling moves the scene with the page at once; only changes of place are eased.
      const by = sy - (pos.s ?? sy), X = b.left + b.width / 2, Y = b.top + b.height * .485; pos.y -= by; if (fly) fly.y -= by; pos.s = sy;
      if (first) start(); first = false;
      pos.x = mix(pos.x, X, mv); pos.y = mix(pos.y, Y, mv); pos.sc = mix(pos.sc, fit, mv);
      if (fly) flight(Math.max(0, Math.min(.1, raw)), X, Y, fit, tl);
      wires.style.opacity = open; left = { x: pos.x, y: pos.y, sc: fly ? Math.min(fit, pos.sc) : pos.sc, home: home() }; } else if (fly) land(tl);
    ptr.x = mix(ptr.x, still ? 0 : ptr.tx, ez * .7); ptr.y = mix(ptr.y, still ? 0 : ptr.ty, ez * .7);
    for (const m of MODES) w[m] = mix(w[m], m === mode ? 1 : 0, ez);
    const goal = mode === 'speaking' || mode === 'listening' ? voice() : 0; level = mix(level, goal, 1 - Math.exp(-dt * (goal > level ? 18 : 6)));
    tint.a = mix(tint.a, tint.ta, ez * .8); tint.c = tint.c.map((v, i) => mix(v, tint.to[i], ez));
    if (!still) flow += dt * (.36 + 1.5 * w.thinking + .35 * w.speaking);
    for (const q of sats) { q.away = mix(q.away, q.gone ? 1 : 0, still ? 1 : 1 - Math.exp(-dt * 9)); q.on = mix(q.on, lit.includes(q.id) ? 1 : 0, still ? 1 : 1 - Math.exp(-dt * 7)); q.x = pos.x + q.side * (W < 641 ? 2.45 : 3.16) * pos.sc; q.y = pos.y + .38 * pos.sc; q.r = .27 * pos.sc * (1 + .12 * q.on); q.p = [q.x, q.y]; }
    const cr = CORE * pos.sc, S = pos.sc / 104;
    for (const n of nodes) {
      n.on = mix(n.on, lit.includes(n.id) ? 1 : peek === n.id ? .55 : 0, still ? 1 : 1 - Math.exp(-dt * 7)); if (n.th == null) continue;
      n.p = at(n.ring, n.th);
    }
    tags();
    wire(cr);
    if (!P || document.hidden) return;
    g.viewport(0, 0, canvas.width, canvas.height); g.disable(g.BLEND);
    quad(P.bg, W / 2, H / 2, [W / 2, H / 2], 1); const B = P.bg; g.uniform2f(B.u('cc'), pos.x, pos.y); g.uniform1f(B.u('cr'), cr); g.uniform1f(B.u('dpr'), dpr); g.uniform1f(B.u('e'), level * w.speaking + w.thinking * .5 + flash); g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    const U = P.dust; g.useProgram(U.p); g.bindBuffer(g.ARRAY_BUFFER, P.d); const da = U.a('p'); g.enableVertexAttribArray(da); g.vertexAttribPointer(da, 4, g.FLOAT, false, 0, 0); g.uniform2f(U.u('res'), W, H); g.uniform2f(U.u('cc'), pos.x, pos.y); g.uniform2f(U.u('par'), ptr.x * .6, ptr.y * .6); g.uniform1f(U.u('t'), t); g.uniform1f(U.u('sc'), Math.max(70, pos.sc)); g.uniform1f(U.u('dpr'), dpr); g.drawArrays(g.POINTS, 0, P.n);
    ribbon(0, false); ribbon(1, false);
    const C = P.core, cv = cr * vis; if (cv > 1) { quad(C, pos.x, pos.y, [cv, -cv], 2.3); g.uniform1f(C.u('t'), t + 20); g.uniform1f(C.u('lv'), level); g.uniform1f(C.u('px'), 1 / (cv * dpr)); g.uniform2f(C.u('eye'), ptr.x, ptr.y); for (const [n, m] of [['wI', 'idle'], ['wL', 'listening'], ['wT', 'thinking'], ['wS', 'speaking']]) g.uniform1f(C.u(n), w[m]); g.uniform1f(C.u('dial'), 1); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
    for (const q of sats) if (q.live && q.away < .96 && open > .3) { q.r *= (1 - q.away) * Math.min(1, (open - .3) * 1.6); quad(C, q.x, q.y, [q.r, -q.r], 1.95); g.uniform3fv(C.u('tint'), q.linked ? q.rgb : q.rgb.map((v) => v * .62)); g.uniform1f(C.u('ta'), q.linked ? .8 : 1); g.uniform1f(C.u('dial'), 0); g.uniform1f(C.u('px'), 1 / (q.r * dpr)); g.uniform1f(C.u('t'), t * .7 + 60 + q.side * 9); g.uniform1f(C.u('wT'), q.on); g.uniform1f(C.u('wS'), 0); g.uniform1f(C.u('wL'), 0); g.uniform1f(C.u('wI'), 1 - q.on); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
    ribbon(0, true); ribbon(1, true);
  }
  const find = (id) => nodes.find((x) => x.id === id) ?? sats.find((x) => x.id === id);
  // Puts each message beside its app, on the app's own side, without covering another.
  function tags() {
    if (!links.length) return; const free = { l: 84, r: 84 };
    const L = links.map((l) => ({ l, n: find(l.id) ?? { p: [pos.x + 1, pos.y + H] } })).filter((x) => x.n.p).sort((p, q) => p.n.p[1] - q.n.p[1]);
    for (const { l, n } of L) { const sd = n.p[0] < pos.x ? 'l' : 'r', hh = l.el.offsetHeight, y = Math.max(free[sd], Math.min(H - 250 - hh, n.p[1] - hh / 2)); free[sd] = y + hh + 14; const k = sd + y.toFixed(0); if (k === l.k) continue; l.k = k; l.el.style.top = y.toFixed(0) + 'px'; l.el.style[sd === 'l' ? 'left' : 'right'] = '2.6vw'; l.el.style[sd === 'l' ? 'right' : 'left'] = 'auto'; l.el.style.visibility = 'visible'; }
  }
  // Light running from the core to each app in use, and a thin line from a message to its app, and the points themselves.
  function wire(cr) {
    let h = '';
    // What the other Nikos know flows inwards, to the core.
    for (const q of sats) if (q.live && q.away < .5 && q.x != null) { const x0 = q.x - q.side * q.r * 1.25, x1 = pos.x + q.side * cr * 1.6, yy = q.y, y1 = pos.y + cr * .12, d = `M${x0.toFixed(1)} ${yy.toFixed(1)}Q${((x0 + x1) / 2).toFixed(1)} ${(yy + 6).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
      if (q.linked) h += `<path d="${d}" stroke="${q.hex}" opacity="${(.28 + .5 * q.on).toFixed(2)}"/><path d="${d}" stroke="#fff" stroke-width="${(1.6 + q.on).toFixed(1)}" stroke-dasharray="${q.on > .3 ? '10 30' : '5 85'}" stroke-dashoffset="${(-t * (q.on > .3 ? 90 : 26) % (q.on > .3 ? 40 : 90)).toFixed(1)}" opacity="${(.55 + .4 * q.on).toFixed(2)}"/>`;
      if (S0() > .5) h += `<text x="${q.x.toFixed(1)}" y="${(q.y + q.r + 22).toFixed(1)}" text-anchor="middle" fill="${q.on > .3 ? '#fff' : '#b6bfd2'}" opacity="${q.linked ? 1 : .8}" font-size="14">${q.name}</text>`; }
    for (const n of nodes) if (n.p) { const [x, y] = n.p, k = Math.max(.6, Math.min(1.2, S0())), want = links.some((l) => l.id === n.id), c = want ? '#ffb08f' : n.on > .05 ? n.hex : '#dfe9ff';
      h += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${((want ? 9 : 5) * k + n.on * 11 * k).toFixed(1)}" fill="${c}" opacity="${(.14 + n.on * .16).toFixed(2)}"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${((want ? 3.4 : 2) * k + n.on * 2.6 * k).toFixed(1)}" fill="${c}" opacity="${(want || n.on > .05 ? 1 : .62)}"/>`;
      if (n.on > .4 && S0() > .5) h += `<text x="${x.toFixed(1)}" y="${(y + 27).toFixed(1)}" text-anchor="middle" fill="#f4f7ff" font-size="15" opacity="${((n.on - .4) / .6).toFixed(2)}">${esc(n.name)}</text>`; }
    for (const n of nodes) if (n.on > .05 && n.p) {
      const [x, y] = n.p, dx = x - pos.x, dy = y - pos.y, d = Math.hypot(dx, dy) || 1; if (d < cr * 1.2) continue;
      const sx = pos.x + dx / d * cr * 1.02, sy = pos.y + dy / d * cr * 1.02, e = Math.max(0, d - 7), ex = pos.x + dx / d * e, ey = pos.y + dy / d * e, mx = (sx + ex) / 2 - dy * .16, my = (sy + ey) / 2 + dx * .16, q = `M${sx.toFixed(1)} ${sy.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      h += `<path d="${q}" stroke="${n.hex}" stroke-width="7" opacity="${(n.on * .14).toFixed(2)}"/><path d="${q}" stroke="${n.hex}" stroke-width="1.4" opacity="${(n.on * .55).toFixed(2)}"/><path d="${q}" stroke="#fff" stroke-width="2.4" stroke-dasharray="16 74" stroke-dashoffset="${(-t * 150 % 90).toFixed(1)}" opacity="${(n.on * .95).toFixed(2)}"/>`;
    }
    for (const l of links) { const n = find(l.id); if (!n?.p || !l.el.isConnected) continue; const b = l.el.getBoundingClientRect(); if (!b.width) continue; const left = b.left + b.width / 2 < pos.x, x = left ? b.right : b.left, y = b.top + b.height / 2, k = left ? 26 : -26, [nx, ny] = n.p, d = Math.hypot(nx - x - k, ny - y) || 1, r = 9; const same = Math.max(0, Math.min(1, (left ? pos.x - nx : nx - pos.x) / 90)); if (d < r || !same) continue; h += `<path d="M${x} ${y}h${k}L${(nx - (nx - x - k) / d * r).toFixed(1)} ${(ny - (ny - y) / d * r).toFixed(1)}" stroke="#dbe6ff" opacity="${(same * .4).toFixed(2)}"/><circle cx="${x}" cy="${y}" r="2.5" fill="#fff" opacity=".8"/>`; }
    if (h !== wire.h) { wires.innerHTML = h; wire.h = h; }
  }
  const S0 = () => pos.sc / 104;
  raf = requestAnimationFrame(frame); here++;
  return {
    set(list) { const old = Object.fromEntries(nodes.map((x) => [x.id, x.on])); nodes = list.map((a) => ({ ...a, on: old[a.id] ?? 0, rgb: rgb(a.hex) })); shape = ''; },
    view: start, light(ids) { lit = ids; }, links(l) { links = l; }, mode(m) { mode = m; }, peek(id) { peek = id; }, linked(id, on) { const q = sats.find((x) => x.id === id); if (q) q.linked = on; },
    away(id, on) { const q = sats.find((x) => x.id === id); if (q) q.gone = on; }, spot(id) { const q = sats.find((x) => x.id === id); return q?.x == null ? null : { x: q.x, y: q.y, r: .27 * pos.sc }; }, flying: () => !!fly,
    tint(c) { tint.ta = c ? 1 : 0; if (c) tint.to = c; },
    stop() { here--; if (fly) land(pos.tilt); cancelAnimationFrame(raf); removeEventListener('pointermove', move); canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', back); },
  };
}
