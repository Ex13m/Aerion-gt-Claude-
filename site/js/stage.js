// Один WebGL-холст на всю страницу: HDR, сглаживание, свечение, плёночная кривая.
import * as T from '../vendor/three.module.min.js';

const VS = 'varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const quad = (fs, u) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;uniform sampler2D t;uniform vec2 s,px;' + fs, uniforms: { t: { value: null }, s: { value: new T.Vector2(1, 1) }, px: { value: new T.Vector2() }, ...u }, depthTest: false, depthWrite: false });

export class Stage {
  constructor(canvas, tier) {
    this.tier = tier; this.canvas = canvas;
    const r = this.r = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance', stencil: false }); r.setPixelRatio(1); r.autoClear = false; r.toneMapping = T.NoToneMapping; r.info.autoReset = true;
    this.half = !!r.getContext().getExtension('EXT_color_buffer_float') || !!r.getContext().getExtension('EXT_color_buffer_half_float'); r.getContext().getExtension('OES_texture_float_linear');
    this.fs = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), null); this.fs.frustumCulled = false; this.cam = new T.Camera(); this.sc = new T.Scene(); this.sc.add(this.fs);
    this.down = quad(`uniform float k;void main(){vec2 u=v*s;vec2 m=s-px;vec3 c=vec3(0.);float w=0.;for(int i=-1;i<=2;i++)for(int j=-1;j<=2;j++){vec2 o=(vec2(float(i),float(j))-.5)*px*1.0;float a=(i==0||i==1?3.:1.)*(j==0||j==1?3.:1.);vec3 q=min(texture2D(t,clamp(u+o,px*.5,m)).rgb,vec3(40.));if(k>0.){float l=max(q.r,max(q.g,q.b));q*=smoothstep(k,k*2.2,l);a/=1.+l*.25;}c+=q*a;w+=a;}gl_FragColor=vec4(c/w,1.);}`, { k: { value: 0 } });
    this.up = quad(`uniform float a;void main(){vec2 u=v*s,m=s-px*.5;vec3 c=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)c+=texture2D(t,clamp(u+vec2(float(i),float(j))*px,px*.5,m)).rgb*(i==0?2.:1.)*(j==0?2.:1.);gl_FragColor=vec4(c/16.*a,1.);}`, { a: { value: 1 } }); this.up.blending = T.AdditiveBlending; this.up.transparent = true;
    this.fin = quad(`uniform sampler2D b;uniform float e,g,vg,fade,seed;uniform vec2 sb,sz;uniform vec3 tint;uniform float rad;
vec3 film(vec3 x){x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.);}
void main(){vec3 c=texture2D(t,v*s).rgb+texture2D(b,v*sb).rgb*g;vec2 q=v-.5;c*=e*1.55*(1.-vg*dot(q,q)*1.5);c=film(c);c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+seed)*43758.5453)-.5)/255.;vec2 d=abs(v-.5)*sz-sz*.5+rad;float m=rad>0.?clamp(.5-(length(max(d,0.))-rad),0.,1.):1.;gl_FragColor=vec4(mix(tint,c,fade)*m,m);}`, { b: { value: null }, sb: { value: new T.Vector2() }, e: { value: 1 }, g: { value: .5 }, vg: { value: .35 }, fade: { value: 1 }, seed: { value: 0 }, tint: { value: new T.Vector3() }, rad: { value: 0 }, sz: { value: new T.Vector2() } });
    this.scale = 1;
  }
  size(w, h) {
    if (this.W === w && this.H === h) return; this.W = w; this.H = h; this.r.setSize(w, h, false); this.rt?.dispose(); this.bl?.forEach(b => b.dispose());
    this.rt = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: this.tier ? 4 : 2, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    this.bl = Array.from({ length: 5 }, (_, i) => new T.WebGLRenderTarget(Math.max(4, w >> i + 1), Math.max(4, h >> i + 1), { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }));
  }
  pass(m, dst, w, h) { this.fs.material = m; if (dst) { dst.viewport.set(0, 0, w, h); dst.scissor.set(0, 0, w, h); dst.scissorTest = true; } this.r.setRenderTarget(dst); this.r.render(this.sc, this.cam); }
  clear() { this.r.setRenderTarget(null); this.r.setScissorTest(false); this.r.setViewport(0, 0, this.W, this.H); this.r.setClearColor(0, 0); this.r.clear(true, true, false); }
  // rect в пикселях холста от левого верхнего угла; layers: [сцена, камера]
  draw(rect, layers, o = {}) {
    const { r, rt } = this, w = Math.max(2, Math.min(this.W, Math.round(rect[2] * this.scale))), h = Math.max(2, Math.min(this.H, Math.round(rect[3] * this.scale)));
    rt.viewport.set(0, 0, w, h); rt.scissor.set(0, 0, w, h); rt.scissorTest = true; r.setRenderTarget(rt); r.setClearColor(o.bg ?? 0, 1); r.clear(true, true, false);
    layers.forEach(([s, c, pre, post], i) => { if (i) r.clearDepth(); pre?.(); r.render(s, c); post?.(); });
    // свечение
    let src = rt, sw = w, sh = h; const D = this.down.uniforms, n = this.bl.length; D.k.value = o.thr ?? 1.1;
    const dim = i => [Math.max(2, w >> i + 1), Math.max(2, h >> i + 1)];
    for (let i = 0; i < n; i++) { const b = this.bl[i], [a, c] = dim(i); D.t.value = src.texture; D.s.value.set(sw / src.width, sh / src.height); D.px.value.set(1 / src.width, 1 / src.height); this.pass(this.down, b, a, c); D.k.value = 0; src = b; sw = a; sh = c; }
    const Q = this.up.uniforms; for (let i = n - 1; i > 0; i--) { const [a, c] = dim(i), [e, f] = dim(i - 1), b = this.bl[i]; Q.t.value = b.texture; Q.s.value.set(a / b.width, c / b.height); Q.px.value.set(1 / b.width, 1 / b.height); Q.a.value = .82; this.pass(this.up, this.bl[i - 1], e, f); }
    const F = this.fin.uniforms, [a, c] = dim(0); F.t.value = rt.texture; F.s.value.set(w / rt.width, h / rt.height); F.b.value = this.bl[0].texture; F.sb.value.set(a / this.bl[0].width, c / this.bl[0].height); F.e.value = o.exp ?? 1; F.g.value = o.bloom ?? .16; F.vg.value = o.vig ?? .3; F.fade.value = o.fade ?? 1; F.seed.value = (F.seed.value + 7.13) % 100; F.tint.value.set(...(o.tint || [0, 0, 0])); F.rad.value = o.rad || 0; F.sz.value.set(rect[2], rect[3]);
    r.setRenderTarget(null); const y = this.H - rect[1] - rect[3]; r.setViewport(rect[0], y, rect[2], rect[3]); r.setScissor(rect[0], y, rect[2], rect[3]); r.setScissorTest(true); this.fs.material = this.fin; r.render(this.sc, this.cam); r.setScissorTest(false);
  }
}
