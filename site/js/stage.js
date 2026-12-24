// Один WebGL-холст на всю страницу: HDR, сглаживание, свечение, плёночная кривая.
import * as T from '../vendor/three.module.min.js';

const V4 = new T.Vector3(), V5 = new T.Vector3();
const VS = 'varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const quad = (fs, u) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;uniform sampler2D t;uniform vec2 s,px;' + fs, uniforms: { t: { value: null }, s: { value: new T.Vector2(1, 1) }, px: { value: new T.Vector2() }, ...u }, depthTest: false, depthWrite: false });

export class Stage {
  constructor(canvas, tier) {
    this.tier = tier; this.canvas = canvas;
    const r = this.r = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance', stencil: false }); r.setPixelRatio(1); r.autoClear = false; r.toneMapping = T.NoToneMapping; r.info.autoReset = true; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; this.fx = tier ? 2 : 1; this.prev = new Map();
    this.half = !!r.getContext().getExtension('EXT_color_buffer_float') || !!r.getContext().getExtension('EXT_color_buffer_half_float'); r.getContext().getExtension('OES_texture_float_linear');
    this.fs = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), null); this.fs.frustumCulled = false; this.cam = new T.Camera(); this.sc = new T.Scene(); this.sc.add(this.fs);
    this.down = quad(`uniform float k;void main(){vec2 u=v*s;vec2 m=s-px;vec3 c=vec3(0.);float w=0.;for(int i=-1;i<=2;i++)for(int j=-1;j<=2;j++){vec2 o=(vec2(float(i),float(j))-.5)*px*1.0;float a=(i==0||i==1?3.:1.)*(j==0||j==1?3.:1.);vec3 q=min(texture2D(t,clamp(u+o,px*.5,m)).rgb,vec3(40.));if(k>0.){float l=max(q.r,max(q.g,q.b));q*=smoothstep(k,k*2.2,l);a/=1.+l*.25;}c+=q*a;w+=a;}gl_FragColor=vec4(c/w,1.);}`, { k: { value: 0 } });
    this.up = quad(`uniform float a;void main(){vec2 u=v*s,m=s-px*.5;vec3 c=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)c+=texture2D(t,clamp(u+vec2(float(i),float(j))*px,px*.5,m)).rgb*(i==0?2.:1.)*(j==0?2.:1.);gl_FragColor=vec4(c/16.*a,1.);}`, { a: { value: 1 } }); this.up.blending = T.AdditiveBlending; this.up.transparent = true;
    // фон за машиной: размытие движения по глубине и глубина резкости объектива
    this.back = quad(`uniform sampler2D d;uniform mat4 inv,pv;uniform float mo,co,fo,seed;uniform vec2 sz;uniform int N;
void main(){vec2 u=v*s;float z=texture2D(d,u).r;vec4 w=inv*vec4(v*2.-1.,z*2.-1.,1.);w/=w.w;vec4 q=pv*vec4(w.xyz,1.);vec2 ve=q.w>0.?(v-(q.xy/q.w*.5+.5))*mo:vec2(0.);float l=length(ve*sz);if(l>34.)ve*=34./l;float c=co*clamp(1.-fo/max(distance(w.xyz,cameraPosition),1.),0.,1.);
float g=fract(52.9829189*fract(dot(gl_FragCoord.xy+seed,vec2(.06711056,.00583715))));vec3 o=vec3(0.);float k=0.;vec2 m=s-px*.5;for(int i=0;i<N;i++){float f=(float(i)+g)/float(N),a=float(i)*2.39996+g*6.283;vec2 e=v+ve*(f-.5)+vec2(cos(a),sin(a))*sqrt(f)*c/sz;vec3 t3=min(texture2D(t,clamp(e*s,px*.5,m)).rgb,vec3(30.));float b=1.+min(max(t3.r,max(t3.g,t3.b)),6.)*.35*step(.3,c);o+=t3*b;k+=b;}gl_FragColor=vec4(o/k,1.);}`, { d: { value: null }, inv: { value: new T.Matrix4() }, pv: { value: new T.Matrix4() }, mo: { value: 0 }, co: { value: 0 }, fo: { value: 12 }, seed: { value: 0 }, sz: { value: new T.Vector2() }, N: { value: 14 } });
    // лучи солнца сквозь дымку: радиальное размытие ярких участков
    this.rays = quad(`uniform vec2 c;uniform float asp;void main(){vec2 u=v,e=(c-v)*.92/28.;vec3 o=vec3(0.);float w=1.,k=0.;float g=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));u+=e*g;for(int i=0;i<28;i++){vec3 q=texture2D(t,clamp(u,vec2(.002),vec2(.998))*s).rgb;o+=min(q,vec3(6.))*w;k+=w;w*=.955;u+=e;}gl_FragColor=vec4(o/k,1.);}`, { c: { value: new T.Vector2() }, asp: { value: 1 } });
    this.fin = quad(`uniform sampler2D b,ry;uniform float e,g,vg,fade,seed,gr,sh,rk,fl;uniform vec2 sb,sz,sr,sun;uniform vec3 tint,rc;uniform float rad;
vec3 film(vec3 x){x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.);}
float disc(vec2 p,float r,float k){return smoothstep(r,r*k,length(p));}
void main(){vec2 q=v-.5,u=v*s,m=s-px*.5;vec3 c=texture2D(t,u).rgb;if(sh>0.){vec3 a=texture2D(t,min(u+vec2(px.x,0.),m)).rgb+texture2D(t,max(u-vec2(px.x,0.),px*.5)).rgb+texture2D(t,min(u+vec2(0.,px.y),m)).rgb+texture2D(t,max(u-vec2(0.,px.y),px*.5)).rgb;vec3 h=c*4.-a;c+=clamp(h*sh,-c*.35,c*.35);}
if(gr>0.){vec2 k=q*dot(q,q)*.0062;c.r=mix(c.r,texture2D(t,clamp((v-k)*s,px*.5,m)).r,.9);c.b=mix(c.b,texture2D(t,clamp((v+k)*s,px*.5,m)).b,.9);}
c+=texture2D(b,v*sb).rgb*g;if(rk>0.)c+=texture2D(ry,v*sr).rgb*rk*rc;
if(fl>0.){vec2 a=vec2(sz.x/sz.y,1.),d=sun-.5;vec3 f=vec3(0.);f+=vec3(.9,.45,.2)*disc((v-.5+d*.45)*a,.055,.75)*.5;f+=vec3(.25,.6,.9)*disc((v-.5+d*.80)*a,.11,.9)*.28;f+=vec3(.5,.9,.6)*disc((v-.5-d*.35)*a,.028,.6)*.6;f+=vec3(.9,.6,.35)*disc((v-.5+d*1.25)*a,.20,.94)*.16;c+=f*fl*rc;}
c*=e*1.55*(1.-vg*dot(q,q)*1.5);c=film(c);c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
if(gr>0.){float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.+.09*gr);c+=gr*(vec3(-.016,.001,.020)*(1.-l)*(1.-l)+vec3(.018,.006,-.014)*l*l);c=mix(c,c*c*(3.-2.*c),.16*gr);c+=(fract(sin(dot(floor(gl_FragCoord.xy*.75),vec2(12.9898,78.233))+seed*1.7)*43758.5453)-.5)*.018*gr*(1.-l*.6);}
c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+seed)*43758.5453)-.5)/255.;vec2 d=abs(v-.5)*sz-sz*.5+rad;float k=rad>0.?clamp(.5-(length(max(d,0.))-rad),0.,1.):1.;gl_FragColor=vec4(mix(tint,c,fade)*k,k);}`, { b: { value: null }, ry: { value: null }, sb: { value: new T.Vector2() }, sr: { value: new T.Vector2() }, sun: { value: new T.Vector2() }, rc: { value: new T.Vector3(1, 1, 1) }, e: { value: 1 }, g: { value: .5 }, vg: { value: .35 }, gr: { value: 0 }, sh: { value: 0 }, rk: { value: 0 }, fl: { value: 0 }, fade: { value: 1 }, seed: { value: 0 }, tint: { value: new T.Vector3() }, rad: { value: 0 }, sz: { value: new T.Vector2() } });
    this.scale = 1;
  }
  size(w, h) {
    if (this.W === w && this.H === h) return; this.W = w; this.H = h; this.r.setSize(w, h, false); this.rt?.dispose(); this.rw?.dispose(); this.rw = null; this.rr?.dispose(); this.bl?.forEach(b => b.dispose());
    this.rt = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: this.tier ? 4 : 2, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    this.rr = new T.WebGLRenderTarget(Math.max(4, w >> 2), Math.max(4, h >> 2), { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    this.bl = Array.from({ length: 5 }, (_, i) => new T.WebGLRenderTarget(Math.max(4, w >> i + 1), Math.max(4, h >> i + 1), { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }));
  }
  pass(m, dst, w, h) { this.fs.material = m; if (dst) { dst.viewport.set(0, 0, w, h); dst.scissor.set(0, 0, w, h); dst.scissorTest = true; } this.r.setRenderTarget(dst); this.r.render(this.sc, this.cam); }
  // матрицы прошлого кадра для каждого вида; при склейке смаз отключается
  motion(b, c) { const P = this.prev.get(b.key), vp = new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), q = c.quaternion, p = c.position; let mo = 0; if (P && P.p.distanceTo(p) < 14 && P.q.angleTo(q) < .22) mo = (b.motion || 0) * Math.min(1.6, .0167 / Math.max(.004, b.dt || .0167)) * .55; const out = { mo, pv: P ? P.vp : vp }; this.prev.set(b.key, { vp, p: p.clone(), q: q.clone() }); return mo > 0 || b.dof > .25 ? out : null; }
  clear() { this.r.setRenderTarget(null); this.r.setScissorTest(false); this.r.setViewport(0, 0, this.W, this.H); this.r.setClearColor(0, 0); this.r.clear(true, true, false); }
  // rect в пикселях холста от левого верхнего угла; layers: [сцена, камера]
  draw(rect, layers, o = {}) {
    const { r, rt } = this, w = Math.max(2, Math.min(this.W, Math.round(rect[2] * this.scale))), h = Math.max(2, Math.min(this.H, Math.round(rect[3] * this.scale)));
    const view = q => { q.viewport.set(0, 0, w, h); q.scissor.set(0, 0, w, h); q.scissorTest = true; r.setRenderTarget(q); }, cam0 = layers[0][1], B = this.fx && o.back ? this.motion(o.back, cam0) : null; let L = layers;
    if (B) { // мир рисуется отдельно, чтобы размыть его за резкой машиной
      this.rw ??= new T.WebGLRenderTarget(this.W, this.H, { type: T.HalfFloatType, samples: this.tier ? 4 : 2, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthTexture: new T.DepthTexture(this.W, this.H, T.UnsignedIntType) }); const rw = this.rw; view(rw); r.setClearColor(0, 1); r.clear(true, true, false); const [sc, c, pre, post] = layers[0]; pre?.(); r.render(sc, c); post?.();
      const U = this.back.uniforms; U.t.value = rw.texture; U.d.value = rw.depthTexture; U.s.value.set(w / rw.width, h / rw.height); U.px.value.set(1 / rw.width, 1 / rw.height); U.sz.value.set(w, h); U.mo.value = B.mo; U.co.value = (o.back.dof || 0) * h / 700; U.fo.value = o.back.focus || 12; U.seed.value = (U.seed.value + 5.588) % 64; U.N.value = this.fx > 1 ? 16 : 8; U.inv.value.copy(cam0.matrixWorld).multiply(cam0.projectionMatrixInverse); U.pv.value.copy(B.pv);
      view(rt); r.clear(true, true, false); this.fs.material = this.back; this.sc.updateMatrixWorld(); this.back.uniforms.cameraPosition ??= { value: new T.Vector3() }; this.cam.matrixWorld.copyPosition(cam0.matrixWorld); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false; r.render(this.sc, this.cam); this.cam.matrixWorld.identity(); L = layers.slice(1);
    } else { view(rt); r.setClearColor(o.bg ?? 0, 1); r.clear(true, true, false); }
    L.forEach(([s, c, pre, post], i) => { if (i || B) r.clearDepth(); pre?.(); r.render(s, c); post?.(); });
    // свечение
    let src = rt, sw = w, sh = h; const D = this.down.uniforms, n = this.bl.length; D.k.value = o.thr ?? 1.1;
    const dim = i => [Math.max(2, w >> i + 1), Math.max(2, h >> i + 1)];
    for (let i = 0; i < n; i++) { const b = this.bl[i], [a, c] = dim(i); D.t.value = src.texture; D.s.value.set(sw / src.width, sh / src.height); D.px.value.set(1 / src.width, 1 / src.height); this.pass(this.down, b, a, c); D.k.value = 0; src = b; sw = a; sh = c; }
    const Q = this.up.uniforms; for (let i = n - 1; i > 0; i--) { const [a, c] = dim(i), [e, f] = dim(i - 1), b = this.bl[i]; Q.t.value = b.texture; Q.s.value.set(a / b.width, c / b.height); Q.px.value.set(1 / b.width, 1 / b.height); Q.a.value = .82; this.pass(this.up, this.bl[i - 1], e, f); }
    const F = this.fin.uniforms, [a, c] = dim(0), sun = this.fx && o.sun; F.rk.value = F.fl.value = 0;
    if (sun) { const p = V4.copy(sun.dir).multiplyScalar(1e4).add(cam0.position).project(cam0), fw = V5.set(0, 0, -1).applyQuaternion(cam0.quaternion).dot(sun.dir), x = p.x * .5 + .5, y = p.y * .5 + .5, off = Math.max(Math.abs(x - .5), Math.abs(y - .5)), k = fw > .15 ? Math.min(1, Math.max(0, (1.15 - off) / .55)) * sun.k : 0; if (k > .01) { const R = this.rays.uniforms, b = this.bl[1], [e, f] = dim(1), W4 = Math.max(2, w >> 2), H4 = Math.max(2, h >> 2); R.t.value = b.texture; R.s.value.set(e / b.width, f / b.height); R.c.value.set(x, y); this.pass(this.rays, this.rr, Math.min(W4, this.rr.width), Math.min(H4, this.rr.height)); F.ry.value = this.rr.texture; F.sr.value.set(Math.min(W4, this.rr.width) / this.rr.width, Math.min(H4, this.rr.height) / this.rr.height); F.rk.value = k * .85; F.sun.value.set(x, y); F.fl.value = off < .5 ? sun.vis * k * .055 : 0; } }
    F.gr.value = o.grade ?? 0; F.sh.value = this.fx > 1 && o.grade === 1 ? .07 : 0; F.px.value.set(1 / rt.width, 1 / rt.height); F.t.value = rt.texture; F.s.value.set(w / rt.width, h / rt.height); F.b.value = this.bl[0].texture; F.sb.value.set(a / this.bl[0].width, c / this.bl[0].height); F.e.value = o.exp ?? 1; F.g.value = o.bloom ?? .16; F.vg.value = o.vig ?? .3; F.fade.value = o.fade ?? 1; F.seed.value = (F.seed.value + 7.13) % 100; F.tint.value.set(...(o.tint || [0, 0, 0])); F.rad.value = o.rad || 0; F.sz.value.set(rect[2], rect[3]);
    r.setRenderTarget(null); const y = this.H - rect[1] - rect[3]; r.setViewport(rect[0], y, rect[2], rect[3]); r.setScissor(rect[0], y, rect[2], rect[3]); r.setScissorTest(true); this.fs.material = this.fin; r.render(this.sc, this.cam); r.setScissorTest(false);
  }
}
