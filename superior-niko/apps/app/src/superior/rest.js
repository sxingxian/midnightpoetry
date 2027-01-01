/* eslint-disable */
// Niko at rest: the standby screen, drawn with plain WebGL (no library), as in the approved mockup. Afloat on dark water,
// as an eclipse that holds the time, or loosened into drifting glass. Niko goes there from where it is, and comes back.
import { CORE, coreF, D, HEAD, LINE_F, LINE_V, NOISE, QUAD_V, still, TAU } from './orbit.js';
// The water: how far away the eye is, and how high above it, in Niko's own size.
const ZC=4.6,D0=.7;
const PAL=`vec3 pal(float x){x=fract(x)*4.;float f=fract(x);f=f*f*(3.-2.*f);vec3 A=vec3(.40,.82,1.),B=vec3(.47,.42,1.),C=vec3(1.,.47,.79),E=vec3(1.,.73,.52);return x<1.?mix(A,B,f):x<2.?mix(B,C,f):x<3.?mix(C,E,f):mix(E,A,f);}`;
// Everything behind Niko: the sky, the water it floats on, the corona of the eclipse, and the shock waves.
const SCENE=`${HEAD}in vec2 v;out vec4 o;uniform vec2 res,cc;uniform float dpr,t,S,cr,kw,ke,kd,lev,cy,br,flash,bd0,dia;uniform vec4 wv,pg;uniform vec3 rp;uniform sampler2D tex;${NOISE}${PAL}
float fb(vec3 p){return n(p)*.55+n(p*2.1)*.3+n(p*4.3)*.15;}
vec3 sky(vec2 p,float hy){
 float d=length((p-cc)/vec2(1.35,1.))/cr;
 vec3 c=vec3(.012,.012,.02)+vec3(.12,.19,.46)*.62*exp(-d*.62)*(1.+flash)+vec3(.30,.12,.26)*.32*exp(-length(p-cc-vec2(-cr*2.6,cr*1.7))/cr*.62)+vec3(.12,.19,.46)*.2*exp(-length(p-cc-vec2(cr*3.,-cr*1.4))/cr*.7);
 c*=1.-.8*ke;
 if(kw>.01){ // Curtains of Niko's own colours, standing on the horizon.
  float h=(hy-p.y)/res.y,x=(p.x-res.x*.5)/max(res.x*.75,res.y*.9);vec3 a=vec3(0);
  for(int i=0;i<3;i++){float f=float(i);float w=fb(vec3(x*1.5+f*3.1,t*.035+f*7.,f))-.5;float b=h-.10-f*.07-w*.34;float ray=.45+.75*n(vec3(x*17.+w*9.,t*.11+f*5.,f*2.));
   a+=pal(.05+f*.21+x*.35+t*.008)*ray*smoothstep(-.05,.03,b)*exp(-max(b,0.)*(6.5-f))*(.42-.08*f);}
  c+=a*kw*(.75+.2*br)*smoothstep(-.02,.1,h);c+=mix(vec3(.25,.35,.8),vec3(1.,.55,.6),.35+.35*x)*exp(-abs(h)*16.)*.17*kw;}
 return c;}
void main(){vec2 p=vec2(gl_FragCoord.x,res.y*dpr-gl_FragCoord.y)/dpr;float hy=cy-${D0}*S;vec3 c;
 float dw=p.y-hy;
 if(kw>.01&&dw>0.){
  float q=${D0}*S/max(dw,.5);vec2 w=vec2((p.x-cc.x)*q/S,(q-1.)*${ZC});float R=length(w);vec2 dr=w/max(R,.01);float sl=0.,crest=0.;
  for(int i=0;i<3;i++){float a=rp[i];float f=a*.62+1.05,e=R-f,g=exp(-e*e*2.4)*exp(-a*.16)*smoothstep(0.,.5,a);sl+=cos(e*7.)*g;crest+=pow(max(0.,sin(e*7.+1.2)),5.)*g;}
  float far=1./(1.+q*q*.22);vec2 nz=vec2(n(vec3(w.x*1.3,w.y*2.2,t*.35))-.5,n(vec3(w.x*1.1+9.,w.y*2.6,t*.3))-.5);
  vec2 off=(dr*sl*.30+nz*.32)*far*S;
  c=sky(vec2(p.x+off.x,2.*hy-p.y+off.y*.6-2.),hy)*.72;
  vec2 m=vec2(p.x+off.x-cc.x,cc.y-(2.*cy-p.y-off.y*.9))/cr;if(max(abs(m.x),abs(m.y))<2.25){vec4 k=texture(tex,m/4.6+.5);c=mix(c,vec3(0),k.a*.35)+k.rgb*.62*exp(-max(0.,p.y-cy)/cr*.55);}
  c+=pal(atan(w.y,w.x)*.16+R*.1+t*.02)*crest*.5*far;
  float gl=pow(max(0.,n(vec3(w.x*5.,w.y*11.,t*.7))-.3)*1.5,7.);c+=vec3(.8,.9,1.)*gl*exp(-abs(p.x-cc.x)/cr*1.1)*.9*far;
  c*=.9+.1*smoothstep(0.,.1,dw/res.y);c=mix(sky(p,hy),c,min(1.,kw*6.));
 }else c=sky(p,hy);
 if(ke>.01){ // The corona: long soft rays that breathe, with one bright bead where the light comes round.
  vec2 u=(p-cc)/cr;u.y=-u.y;float r=length(u),an=atan(u.y,u.x);vec2 d=u/max(r,.001);float e=max(0.,r-1.);
  float s1=n(vec3(d*2.1,t*.05)),s2=n(vec3(d*6.5,t*.09+3.)),s3=n(vec3(d*19.,t*.12+r*.35));
  float reach=.22+.95*pow(s1,2.)*(1.+.28*br);float rays=exp(-e/reach)*(.34+.5*s2+.55*pow(s3,2.));
  float limb=pow(max(dot(d,vec2(cos(bd0),sin(bd0))),0.),5.);
  vec3 k=pal(an*.16+r*.10+t*.02)*rays*(.7+.18*br)*(.75+.8*limb)+vec3(.8,.88,1.)*exp(-e*13.)*(.34+.9*limb);
  k*=smoothstep(.985,1.01,r);c+=k*ke;}
 if(dia>.005){vec2 u=(p-cc)/cr;u.y=-u.y;vec2 b=u-vec2(cos(bd0),sin(bd0));float r=length(b);c+=vec3(.86,.92,1.)*dia*(exp(-r*r*26.)*2.6+.34*exp(-r*2.1)+.8*exp(-abs(b.y)*34.-abs(b.x)*1.1)+.4*exp(-abs(b.x)*46.-abs(b.y)*2.4));}
 for(int i=0;i<2;i++){vec4 W=i==0?wv:pg;if(W.w<.004)continue;float d=length(p-W.xy),th=max(5.,W.z*(i==0?.03:.055));vec3 r=vec3(d-W.z*1.008,d-W.z,d-W.z*.99)/th;vec3 g=exp(-r*r*2.4);c+=g*(i==0?vec3(.9,.78,1.):vec3(1.,.55,.38))*W.w;}
 c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/110.;o=vec4(c,1);}`;
// Niko itself, drawn once to a picture, then put on the screen and mirrored in the water.
const SHOW=`${HEAD}in vec2 v;out vec4 o;uniform sampler2D tex;uniform vec2 res,cc;uniform float cy,S,kw,dpr,al;void main(){vec4 k=texture(tex,v/4.6+.5);
 if(kw>.01){vec2 p=vec2(gl_FragCoord.x,res.y*dpr-gl_FragCoord.y)/dpr;float dw=p.y-(cy-${D0}*S);if(dw>0.){float q=${D0}*S/dw;vec2 w=vec2((p.x-cc.x)*q/S,(q-1.)*${ZC});float R=length(w);float front=smoothstep(.02,-.10,w.y);float in_=smoothstep(1.17,1.10,R);k*=mix(1.,in_,front);}}
 o=k*al;}`;
// Drift: the same glass and light, let go of its shape.
const BLOB=`${HEAD}in vec2 v;out vec4 o;uniform float t,kd,px,br,al;${NOISE}${PAL}
vec4 B[6];float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float map(vec3 p){float d=length(p-B[0].xyz)-B[0].w;for(int i=1;i<6;i++)d=sm(d,length(p-B[i].xyz)-B[i].w,.62);return d;}
void main(){float s=t*.16;
 B[0]=vec4(kd*vec3(.34*sin(s*1.1),.26*sin(s*1.7+1.),0.),mix(.95,.74+.03*br,kd));
 B[1]=vec4(kd*vec3(1.55*sin(s+.6),.85*cos(s*1.3),.35*sin(s*2.)),mix(.9,.47,kd));
 B[2]=vec4(kd*vec3(-1.35*cos(s*.8),1.05*sin(s*1.2+2.),.4*cos(s)),mix(.9,.40,kd));
 B[3]=vec4(kd*vec3(1.1*cos(s*1.25+2.4),-1.15*sin(s*.9+.5),-.3),mix(.9,.34,kd));
 B[4]=vec4(kd*vec3(-1.9*sin(s*.7+2.2),-.7*cos(s*1.1+.4),.2),mix(.9,.25,kd));
 B[5]=vec4(kd*vec3(2.1*cos(s*.6+.9),1.2*sin(s*.75+3.4),0.),mix(.9,.17,kd));
 float f2=9.;for(int i=0;i<6;i++)f2=sm(f2,length(v-B[i].xy)-B[i].w,.62);
 float an=atan(v.y,v.x);vec3 gl=pal(an*.16+t*.03)*exp(-max(f2,0.)*3.4)*.26;vec3 c=gl;float a=0.;
 if(f2<.12){vec3 p=vec3(v,2.);float d,md=9.;vec3 mp=p;for(int i=0;i<40;i++){d=map(p);if(d<md){md=d;mp=p;}p.z-=d*.9;if(d<.003||p.z<-1.6)break;}p=mp;float ed=1.-smoothstep(.004,.004+px*2.2,md);
  if(ed>0.){vec2 e=vec2(.012,0);vec3 N=normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));float z=max(N.z,0.);c=vec3(0);
   vec3 rd=normalize(vec3(-N.xy*.55,-1.));for(int i=0;i<3;i++){float f=float(i);vec3 q=(p+rd*(.12+.42*f))*1.45+vec3(0,t*.06,f*3.);vec3 w=vec3(n(q*1.3+7.),n(q*1.3+19.),n(q*1.3+31.))-.5;q+=w*1.6;float g=1.-abs(2.*n(q*1.5)-1.);c+=pal(p.y*.25+f*.17+w.x*.7+t*.02)*(pow(g,13.)*1.0+pow(g,4.)*.15)*(1.-.24*f);}
   float fr=pow(1.-z,2.2);c+=pal(z*.95+an*.16+n(N*2.+t*.1)*.5+t*.03)*fr*1.3+pal(.55+an*.1)*pow(1.-z,7.)*.9;
   float s1=max(dot(N,normalize(vec3(-.42,.56,.62))),0.),s2=max(dot(N,normalize(vec3(.6,-.66,.45))),0.);c+=pow(s1,80.)*.95+pal(.2)*pow(s1,8.)*.16+pal(.7)*pow(s2,14.)*.24;
   a=.7+.28*fr;c=mix(gl,c,ed);a*=ed;}}
 c=1.-exp(-c*1.35);float fd=smoothstep(3.55,2.9,length(v));o=vec4(c*fd,a)*al;}`;
const DUST_V=`${HEAD}in vec4 p;out float b;uniform vec2 res,cc,par;uniform float t,sc,dpr,hy,kw;void main(){float z=p.z,f=${D}./(${D}.-z);vec2 q=p.xy+vec2(sin(t*.05+p.w*9.),cos(t*.04+p.w*7.))*.12+par*z*.12;vec2 s=cc+vec2(q.x,-q.y)*sc*f;
b=(.25+.75*pow(.5+.5*sin(t*(.4+p.w)+p.w*40.),3.))*clamp(f*.8,.2,1.)*(s.y>hy?1.-kw:1.);gl_PointSize=(1.+1.7*p.w*f)*dpr;gl_Position=vec4(s.x/res.x*2.-1.,1.-s.y/res.y*2.,0,1);}`;
const DUST_F=`${HEAD}in float b;out vec4 o;void main(){float d=length(gl_PointCoord-.5);o=vec4(vec3(.74,.84,1.)*smoothstep(.5,.1,d)*b*.55,0);}`;

/** `from`: where Niko is on screen when it lies down and where it goes back to. `settled`: start asleep. `onUp`: awake again, as soon as the page may show. */
export function createRest({canvas,from,look:first,settled,onUp,onLost}){
 const g=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});if(!g)return null;
 const prog=(v,f)=>{const p=g.createProgram();for(const[k,s]of[[g.VERTEX_SHADER,v],[g.FRAGMENT_SHADER,f]]){const o=g.createShader(k);g.shaderSource(o,s);g.compileShader(o);if(!g.getShaderParameter(o,g.COMPILE_STATUS))throw new Error(g.getShaderInfoLog(o));g.attachShader(p,o)}g.linkProgram(p);const u={};return{p,u:n=>u[n]??=g.getUniformLocation(p,n),a:n=>g.getAttribLocation(p,n)}};
 const P={scene:prog(QUAD_V,SCENE),core:prog(QUAD_V,coreF(true)),show:prog(QUAD_V,SHOW),blob:prog(QUAD_V,BLOB),line:prog(LINE_V,LINE_F),dust:prog(DUST_V,DUST_F)},q=g.createBuffer(),lb=g.createBuffer(),db=g.createBuffer(),N=620;
 g.bindBuffer(g.ARRAY_BUFFER,q);g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),g.STATIC_DRAW);
 {const a=new Float32Array(N*4);for(let i=0;i<N;i++){const th=Math.random()*TAU,rr=1.6+Math.random()**.7*9;a.set([Math.cos(th)*rr*1.3,Math.sin(th)*rr*.8,(Math.random()-.5)*11,Math.random()**2],i*4)}g.bindBuffer(g.ARRAY_BUFFER,db);g.bufferData(g.ARRAY_BUFFER,a,g.STATIC_DRAW)}
 const TS=768,tx=g.createTexture(),fb=g.createFramebuffer();g.bindTexture(g.TEXTURE_2D,tx);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,TS,TS,0,g.RGBA,g.UNSIGNED_BYTE,null);for(const[k,v]of[[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);g.bindFramebuffer(g.FRAMEBUFFER,fb);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tx,0);g.bindFramebuffer(g.FRAMEBUFFER,null);
 const mix=(a,b,k)=>a+(b-a)*k,span=(p,a,b)=>Math.max(0,Math.min(1,(p-a)/(b-a))),io=x=>x<.5?4*x**3:1-(-2*x+2)**3/2,land=x=>1-(1-x)**4,bump=(p,a,b)=>Math.sin(Math.PI*span(p,a,b)),back=x=>{const c=1.5,y=x-1;return 1+(c+1)*y**3+c*y*y};
 const LOOKS=['afloat','eclipse','drift'],k=Object.fromEntries(LOOKS.map(n=>[n,+(n===first)]));let look=first,want=1,p=+!!settled,go=p,raf=0,drawn=0,up=true,t=0,tc=20,flow=0,last=performance.now(),W=0,H=0,dpr=1,cap=Math.min(devicePixelRatio||1,1.5),slow=0,rip=[9,9,9],beat=0,wave=null,ping=null;
 const lost=e=>{e.preventDefault();cancelAnimationFrame(raf);onLost?.()};canvas.addEventListener('webglcontextlost',lost);
 const pos={x:0,y:0,s:60,r:3.7,tilt:.5,pit:.43,open:1,cy:0};
 const at=(ring,th)=>{const r=pos.r,x=Math.cos(th)*r,z=Math.sin(th)*r,a=ring?-pos.tilt:pos.tilt,px=x*Math.cos(a),py=x*Math.sin(a),y2=py*Math.cos(pos.pit)-z*Math.sin(pos.pit),z2=z*Math.cos(pos.pit)+py*Math.sin(pos.pit),f=D/(D-z2);let X=pos.x+px*pos.s*f,Y=pos.y-y2*pos.s*f,dz=z2/r;
  if(pos.kf>0){const w=(ring?2.35:1.62)+.10*Math.sin(t*.84-ring*.9),wx=Math.cos(th)*w,wz=-Math.sin(th)*w,q=1+wz/ZC;X=mix(X,pos.x+wx*pos.s/q,pos.kf);Y=mix(Y,pos.cy-D0*pos.s+D0*pos.s/q,pos.kf);dz=mix(dz,Math.sin(th),pos.kf)}return[X,Y,dz]};
 const SEG=150,buf=new Float32Array((SEG+1)*14);
 function ribbon(ring,front){const L=P.line;let n=0,prev=at(ring,-TAU/SEG);for(let i=0;i<=SEG;i++){const th=i/SEG*TAU,a=at(ring,th),dx=a[0]-prev[0],dy=a[1]-prev[1],m=Math.hypot(dx,dy)||1,wd=5*Math.min(1.2,.5+pos.s/160),nx=-dy/m*wd,ny=dx/m*wd;prev=a;const dep=a[2]*.5+.5,show=front?Math.max(0,Math.min(1,a[2]*9+.5)):Math.max(0,Math.min(1,.5-a[2]*9));let b=(.1+.34*dep)*show*pos.open,c=[.62,.76,1];
   for(let j=0;j<2;j++){const dir=ring?-1:1,bk=(((flow+j*Math.PI+ring)-dir*th)%TAU+TAU)%TAU,v=Math.exp(-bk*3.4)*1.05*show*pos.open*(.4+.6*dep);if(v>.01){const z=v/(b+v)*.7;c=c.map(x=>mix(x,1,z*.6));b+=v}}
   for(const s of[-1,1]){buf.set([a[0]+nx*s,a[1]+ny*s,s,c[0],c[1],c[2],Math.min(1.6,b)],n);n+=7}}
  g.bindBuffer(g.ARRAY_BUFFER,lb);g.bufferData(g.ARRAY_BUFFER,buf,g.DYNAMIC_DRAW);g.useProgram(L.p);g.uniform2f(L.u('res'),W,H);for(const[nm,c,o]of[['p',2,0],['s',1,8],['q',4,12]]){const a=L.a(nm);g.enableVertexAttribArray(a);g.vertexAttribPointer(a,c,g.FLOAT,false,28,o)}g.drawArrays(g.TRIANGLE_STRIP,0,(SEG+1)*2)}
 const quad=(Q,cx,cy,s,K,w=W,h=H)=>{g.useProgram(Q.p);g.bindBuffer(g.ARRAY_BUFFER,q);const a=Q.a('a');g.enableVertexAttribArray(a);g.vertexAttribPointer(a,2,g.FLOAT,false,0,0);g.uniform2f(Q.u('c'),cx,cy);g.uniform2f(Q.u('s'),s[0],s[1]);g.uniform2f(Q.u('res'),w,h);g.uniform1f(Q.u('k'),K)},F=(Q,o)=>{for(const n in o)g.uniform1f(Q.u(n),o[n])};
 function frame(now){raf=requestAnimationFrame(frame);
  // Lying still, half the frames are enough, and kind to a battery. With motion off, one picture is.
  if(p===1&&want&&(still?drawn>2:now-last<30)&&innerWidth===W&&innerHeight===H)return;drawn++;
  const raw=(now-last)/1000,dt=Math.max(0,Math.min(.05,raw));last=now;if(document.hidden)return;
  if(raw>(p===1?.05:.034)&&raw<.3){if(++slow>45&&cap>.75){cap=Math.max(.75,cap-.35);slow=0}}else slow=Math.max(0,slow-.5);
  if(innerWidth!==W||innerHeight!==H||cap!==dpr){W=innerWidth;H=innerHeight;dpr=cap;canvas.width=W*dpr;canvas.height=H*dpr}
  if(!still){t+=dt;tc+=dt*(1-.55*p)}const was=p;if(still)p=want;else p=want>p?Math.min(1,p+dt/3.6):Math.max(0,p-dt/1.35);
  for(const n of LOOKS)k[n]=still?+(n===look):mix(k[n],n===look?1:0,p===0?1:1-Math.exp(-dt*2.2));
  const br=Math.sin(t*.84),tall=W<641,tl=tall?.86:.5,pt=tall?.54:.43,at0=from()??{x:W/2,y:H*.45,sc:Math.min(W,H)*.1},X=at0.x,Y=at0.y,S=at0.sc;
  const aim=want?io(span(p,.06,.78)):1-back(1-p),mv=go=still||p===0?aim:mix(go,aim,1-Math.exp(-dt*16)),ent=io(span(p,.08,.7)),kw=k.afloat,ke=k.eclipse,kd=k.drift;
  const SA=Math.min(W*.205,H*.158),SE=Math.min(W*.37,H*.275)/CORE,SD=Math.min(W*.165,H*.15),cy=H*.715;
  const dip=want?.16*bump(p,.66,.9)*SA:0,rx=W/2,ry=kw*(cy-.75*SA+dip+.045*SA*br)+ke*H*.47+kd*(H*.40+.06*SD*br),rs=(kw*SA+ke*SE+kd*SD)*(1+.012*br);
  pos.x=mix(X,rx,mv);pos.y=mix(Y,ry,mv);pos.s=Math.max(8,mix(S,rs,Math.max(-.12,Math.min(1,mv))));pos.cy=mix(H*1.25,cy,io(span(p,0,.66)));pos.kf=kw*io(span(p,.5,.92));
  pos.tilt=mix(tl,tl*(1-kw)+kd*.25*Math.sin(t*.13),ent);pos.pit=mix(pt,pt+kd*.3*Math.sin(t*.09),ent);pos.r=mix(3.7,kw*3.2+ke*1.5+kd*4.5,ent);
  pos.open=Math.max(0,mix(1,kw*.8+kd*.42,io(span(p,.1,.6))));flow+=still?0:dt*(mix(.36,.14,p)+2.2*bump(p,.05,.95)*(p<1&&p>0));
  const lw=kw*io(span(p,0,.6)),le=ke*io(span(p,.3,.8)),ld=kd*io(span(p,.3,1)),dm=p;
  // Each slow breath sends one ring out over the water; touching down and leaving send bigger ones.
  rip=rip.map(a=>a+dt);const bt=Math.floor((t*.84-Math.PI/2)/TAU);const drop=()=>{let i=0;for(let j=1;j<3;j++)if(rip[j]>rip[i])i=j;rip[i]=0};if(bt!==beat){beat=bt;if(p>.9)drop()}
  if(want&&was<.7&&p>=.7){drop()}if(!want&&was===1&&p<1)drop();
  if(!want&&was>.5&&p<=.5&&!still)wave={e:0};
  const wv=[0,0,0,0];if(wave){wave.e+=dt/1.1;if(wave.e>=1)wave=null;else{const z=wave.e;wv.splice(0,4,pos.x,pos.y,Math.hypot(W,H)*.75*(1-(1-z)**2.4),.8*(1-z)**1.6)}}
  const pg=[0,0,0,0];if(ping){ping.e+=dt/2.8;if(ping.e>=1)ping=null;else{const z=ping.e;pg.splice(0,4,pos.x,pos.y,CORE*pos.s*(1+2.6*(1-(1-z)**2)),.75*Math.min(1,z*9)*(1-z)**1.5)}}
  const flash=want?0:2.4*bump(p,.1,.98),dia=ke*(1.15*bump(p,.56,.98)*(p<1)+.12*p),bd0=.75+t*.05,cr=CORE*pos.s;
  if(!want&&up&&p<.5){up=false;onUp()}
  // Niko, to its picture.
  g.bindFramebuffer(g.FRAMEBUFFER,fb);g.viewport(0,0,TS,TS);g.disable(g.BLEND);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);{const C=P.core;quad(C,.5,.5,[.5/2.3,-.5/2.3],2.3,1,1);F(C,{t:tc,lv:0,px:2.3*2/TS,dial:Math.max(0,1-p*1.6),wI:1,wL:0,wT:want?0:bump(p,0,.6),wS:0,ta:0,ec:le,dm,bd0});g.uniform3f(C.u('tint'),.6,.8,1);g.uniform2f(C.u('eye'),0,0);g.drawArrays(g.TRIANGLE_STRIP,0,4)}
  g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,canvas.width,canvas.height);
  {const C=P.scene;quad(C,W/2,H/2,[W/2,H/2],1);g.uniform2f(C.u('cc'),pos.x,pos.y);F(C,{dpr,t,S:pos.s,cr,kw:lw,ke:le,kd:ld,cy:pos.cy,br:br*p,flash,bd0,dia});g.uniform4fv(C.u('wv'),wv);g.uniform4fv(C.u('pg'),pg);g.uniform3fv(C.u('rp'),rip);g.drawArrays(g.TRIANGLE_STRIP,0,4)}
  g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);
  {const U=P.dust;g.useProgram(U.p);g.bindBuffer(g.ARRAY_BUFFER,db);const a=U.a('p');g.enableVertexAttribArray(a);g.vertexAttribPointer(a,4,g.FLOAT,false,0,0);g.uniform2f(U.u('res'),W,H);g.uniform2f(U.u('cc'),W/2,H*.45);g.uniform2f(U.u('par'),0,0);F(U,{t,sc:Math.max(70,H*.1),dpr,hy:pos.cy-D0*pos.s,kw:lw>.01?1:0});g.drawArrays(g.POINTS,0,N)}
  ribbon(0,false);ribbon(1,false);
  const ca=1-span(ld,.02,.16);if(ca>0){const C=P.show;quad(C,pos.x,pos.y,[cr,-cr],2.3);g.uniform2f(C.u('cc'),pos.x,pos.y);F(C,{cy:pos.cy,S:pos.s,kw:lw,dpr,al:ca});g.drawArrays(g.TRIANGLE_STRIP,0,4)}
  if(ld>.02){const C=P.blob;quad(C,pos.x,pos.y,[cr,-cr],3.6);F(C,{t:t+6,kd:ld,px:1/(cr*dpr),br,al:span(ld,.02,.16)});g.drawArrays(g.TRIANGLE_STRIP,0,4)}
  ribbon(0,true);ribbon(1,true)}
 raf=requestAnimationFrame(frame);
 return{rest(v){want=v?1:0;if(v)up=true},look(l){look=l;drawn=0},ping(){if(!still)ping={e:0}},
  stop(){cancelAnimationFrame(raf);canvas.removeEventListener('webglcontextlost',lost);g.getExtension('WEBGL_lose_context')?.loseContext()}};
}
