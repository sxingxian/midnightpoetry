/* eslint-disable */
// Niko's light over the whole screen, drawn only while something happens: particles, shock waves and light-speed streaks.
const TAU = Math.PI * 2;
// Every particle's place is worked out on the graphics chip from its own few numbers, so thousands cost a phone very little.
const HEAD = '#version 300 es\nprecision highp float;';
const PART_V = `${HEAD}in vec4 s;in vec3 d;in float e;out vec4 c;uniform vec2 res,A,B;uniform float ra,rb,p,kind,dpr,pt,near;uniform vec3 tint;uniform float ta;
const float TAU=6.28318;
float sat(float x){return clamp(x,0.,1.);}
float outc(float x){x=1.-sat(x);return 1.-x*x*x;}
float io(float x){x=sat(x);return x<.5?4.*x*x*x:1.-pow(-2.*x+2.,3.)/2.;}
vec2 rot(vec2 v,float a){float k=cos(a),n=sin(a);return vec2(k*v.x-n*v.y,n*v.x+k*v.y);}
float mn(){return min(res.x,res.y);}
// Where a particle is at a moment, and how bright.
vec3 place(float p){
 if(kind<.5){ // The entrance: a wide spiral of light falls in and becomes Niko, then sparks fly off.
  if(s.w<.72){float q=io((p+.05-.13*s.y)/(.50+.06*s.y));float r=mix(length(res)*(.18+.62*s.z),rb*.96,q);float a=s.x*TAU*3.+(1.-s.z)*2.+q*q*(7.+4.*s.y);
   vec2 disk=vec2(cos(a),sin(a)*.42)*r;disk=rot(disk,-.5);vec2 ball=rot(d.xy,p*5.)*rb;return vec3(B+mix(disk,ball,io((q-.7)/.3)),sat(p*18.)*(.45+.8*q)*(1.-sat((p-.60)/.14)));}
  float k=outc((p-.585)/.40);return vec3(B+rot(normalize(d.xy+.001)*(rb+k*mn()*(.12+.75*s.x*s.x)),k*.7*(s.y-.3)),step(.585,p)*pow(1.-sat((p-.585)/.40),1.6)*1.3);}
 if(kind<1.5){ // The burst: Niko flies apart, and the pieces stream round to where it goes and close up again.
  float far=mix(.34,.62,near);float b=outc((p-.05)/.40);vec2 burst=A+rot(d.xy,b*1.5)*(ra+b*mn()*far*(.25+1.*s.x));
  float q=io((p-.17-.20*s.y)/.55);vec2 ball=B+rot(d.xy*(1.+(1.-q)*3.5),(1.-q)*7.)*rb;vec2 v=B-A;vec2 side=vec2(-v.y,v.x)*(s.z-.32)*.75*sin(3.14159*q);
  return vec3(mix(burst,ball,q)+side,(.55+.7*sin(3.14159*sat(p*1.1)))*smoothstep(.03,.07,p)*(1.-sat((p-.86)/.12)));}
 // Light speed: streaks pour out of a point that slides from the old place to the new one.
 float go=io((p-.18)/.55);vec2 o=mix(A,B,go);float sp=pow(sat(p/.5),2.)*2.2+sat((p-.5)/.5)*1.1;float z=fract(s.y+sp*(.6+.5*s.z));float r=length(res)*.016/(1.02-z);r=mix(r,r*.02,io((p-.66)/.24));
 return vec3(o+normalize(d.xy+.0001)*(r+6.),smoothstep(.0,.16,p)*(1.-sat((p-.80)/.12))*(.15+1.1*z));}
void main(){float lag=kind>1.5?.010+.035*sin(3.14159*sat(p)):.013;vec3 a=place(p-e*lag);
 float x=fract(s.z*3.+s.x*.4)*4.,f=fract(x);vec3 I=vec3(.40,.82,1.),V=vec3(.52,.45,1.),R=vec3(1.,.47,.79),P=vec3(1.,.76,.52);vec3 k=x<1.?mix(I,V,f):x<2.?mix(V,R,f):x<3.?mix(R,P,f):mix(P,I,f);
 k=mix(k,mix(tint,vec3(1.),.25*s.x),ta*.8);k=mix(vec3(dot(k,vec3(.33))),k,1.45);
 c=vec4(mix(k,vec3(1.),.6*step(.93,s.x)),a.z*(1.-e*.96)*(pt>.5?.8:.55));gl_Position=vec4(a.x/res.x*2.-1.,1.-a.y/res.y*2.,0,1);
 gl_PointSize=pt>.5?(1.6+5.2*pow(s.w<.72&&kind<.5?s.y:s.x,5.)+1.4*s.z)*dpr:1.;}`;
const PART_F = `${HEAD}in vec4 c;out vec4 o;uniform float pt;void main(){float g=1.;if(pt>.5){float d=length(gl_PointCoord-.5)*2.;g=exp(-d*d*5.)+smoothstep(.45,.0,d)*.6;}o=vec4(c.rgb*c.a*g,0);}`;
const WAVE_V = `${HEAD}in vec2 a;void main(){gl_Position=vec4(a,0,1);}`;
const WAVE_F = `${HEAD}out vec4 o;uniform vec2 res;uniform float dpr,veil;uniform vec4 w[4];uniform vec3 tint;uniform float ta;
// Each wave: middle x and y, radius, strength. A negative radius is a glow of that size. The ring's edges part into colours.
void main(){vec2 p=vec2(gl_FragCoord.x,res.y*dpr-gl_FragCoord.y)/dpr;vec3 c=vec3(0);
for(int i=0;i<4;i++){vec4 q=w[i];if(q.w<.004)continue;vec2 v=p-q.xy;float d=length(v),t=max(4.,abs(q.z)*.026);
 if(q.z<0.){float g=-q.z;c+=mix(vec3(.70,.84,1.),tint,ta*.5)*q.w*(exp(-d*d/(g*g))+.5*exp(-d/g*1.6)+.55*exp(-abs(v.y)/(g*.035)-abs(v.x)/(g*2.2)));}
 else{vec3 r=vec3(d-q.z*1.007,d-q.z,d-q.z*.990)/t;vec3 e=exp(-r*r*2.6);float in_=smoothstep(q.z,q.z*.45,d)*step(d,q.z);c+=(e*mix(vec3(.95,.72,1.),tint*1.2,ta*.7)+(1.-in_)*step(d,q.z)*vec3(.10,.13,.26)*.55)*q.w;}}
o=vec4(c,veil);}`;

// One canvas over the page for the whole app, so a flight can carry on from one screen to the next. Made on first use,
// kept small while nothing happens, and made anew if a phone takes its memory back.
let made = null;
export function lightOver() {
  if (made) return made;
  const canvas = document.createElement('canvas'); canvas.className = 'sn-fx'; canvas.hidden = true; canvas.setAttribute('aria-hidden', 'true');
  try { made = create(canvas); } catch (e) { console.warn(e); }
  if (!made) return null;
  document.body.append(canvas);
  canvas.addEventListener('webglcontextlost', () => { made = null; canvas.remove(); });
  return made;
}
function create(canvas) {
  const g = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' }); if (!g) return null;
  const prog = (v, f) => { const p = g.createProgram(); for (const [k, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]]) { const o = g.createShader(k); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); g.attachShader(p, o); } g.linkProgram(p); const u = {}; return { p, u: (n) => u[n] ??= g.getUniformLocation(p, n) }; };
  const P = prog(PART_V, PART_F), Q = prog(WAVE_V, WAVE_F), N = innerWidth < 700 ? 5200 : 9000;
  // Two ends for each particle: its head, and the tail of its streak.
  const v = new Float32Array(N * 16); for (let i = 0; i < N; i++) { const z = Math.random() * 2 - 1, a = Math.random() * TAU, r = Math.sqrt(1 - z * z), n = [Math.random(), Math.random(), Math.random(), Math.random(), Math.cos(a) * r, Math.sin(a) * r, z]; v.set([...n, 0], i * 16); v.set([...n, 1], i * 16 + 8); }
  const vp = g.createVertexArray(), vl = g.createVertexArray(), vq = g.createVertexArray(), b = g.createBuffer(), qb = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW);
  for (const [va, st] of [[vp, 64], [vl, 32]]) { g.bindVertexArray(va); for (const [k, n, o] of [['s', 4, 0], ['d', 3, 16], ['e', 1, 28]]) { const l = g.getAttribLocation(P.p, k); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, n, g.FLOAT, false, st, o); } }
  g.bindVertexArray(vq); g.bindBuffer(g.ARRAY_BUFFER, qb); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); const l = g.getAttribLocation(Q.p, 'a'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
  let W = 0, H = 0, dpr = 1, clean = true;
  return {
    draw({ kind, p, a, b, ra, rb, near, tint, ta, waves, veil }) {
      clean = false; canvas.hidden = false; const k = Math.min(devicePixelRatio || 1, 1.5); if (W !== innerWidth || H !== innerHeight || k !== dpr) { W = innerWidth; H = innerHeight; dpr = k; canvas.width = W * dpr; canvas.height = H * dpr; }
      g.viewport(0, 0, canvas.width, canvas.height); g.disable(g.BLEND); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      const f = new Float32Array(16); waves.slice(0, 4).forEach((w, i) => f.set(w, i * 4));
      g.useProgram(Q.p); g.bindVertexArray(vq); g.uniform2f(Q.u('res'), W, H); g.uniform1f(Q.u('dpr'), dpr); g.uniform1f(Q.u('veil'), veil); g.uniform4fv(Q.u('w'), f); g.uniform3fv(Q.u('tint'), tint); g.uniform1f(Q.u('ta'), ta); g.drawArrays(g.TRIANGLES, 0, 3);
      g.useProgram(P.p); const u = P.u; g.uniform2f(u('res'), W, H); g.uniform2f(u('A'), a.x, a.y); g.uniform2f(u('B'), b.x, b.y);
      for (const [n, x] of [['ra', ra], ['rb', rb], ['p', p], ['kind', kind], ['dpr', dpr], ['near', near], ['ta', ta]]) g.uniform1f(u(n), x); g.uniform3fv(u('tint'), tint);
      g.uniform1f(u('pt'), 0); g.bindVertexArray(vl); g.drawArrays(g.LINES, 0, kind === 2 ? N : N * 2); g.uniform1f(u('pt'), 1); g.bindVertexArray(vp); g.drawArrays(g.POINTS, 0, kind === 2 ? N / 4 : N); g.bindVertexArray(null);
    },
    clear() { if (clean) return; clean = true; canvas.hidden = true; canvas.width = canvas.height = 1; W = 0; },
  };
}
