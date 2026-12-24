// Долина Кампильо: рельеф, небо, лес, дома, подъёмники, погода. Метры, X восток, Z юг.
import * as T from '../vendor/three.module.min.js';

export const N = 1025, CELL = 24, HALF = 12288;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const rng = s => () => ((s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6D2B79F5 | 0, (s ^ s >>> 14) >>> 0) / 4294967296);

export async function inflate(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i);
  return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}

// ---------- общий код шейдеров ----------
export const U = {
  uSun: { value: new T.Vector3(0, .3, 1) }, uSunCol: { value: new T.Color() }, uZen: { value: new T.Color() }, uHor: { value: new T.Color() }, uGlow: { value: new T.Color() }, uBelt: { value: new T.Color() },
  uAmb: { value: new T.Color() }, uFogD: { value: 1e-5 }, uTown: { value: 0 }, uStars: { value: 0 }, uTime: { value: 0 }, uCloud: { value: .35 }, uDisc: { value: 1 }, uMist: { value: 0 }, uMistY: { value: 1500 },
  uGeo: { value: null }, uShade: { value: null }, uFar: { value: null }, uNear: { value: null }, uNoise: { value: null }, uHead: { value: new T.Vector3() }, uHeadDir: { value: new T.Vector3(0, 0, 1) }, uHeadI: { value: 0 }, uSnow: { value: 0 },
  uSM: { value: null }, uSMm: { value: new T.Matrix4() }, uSMk: { value: 0 }, uSil: { value: null }, uCar: { value: new T.Vector4(0, -1e5, 0, 0) },
};
const COMMON = /* glsl */`
precision highp float;
uniform vec3 uSun,uSunCol,uZen,uHor,uGlow,uBelt,uAmb,uHead,uHeadDir;uniform float uFogD,uTown,uStars,uTime,uCloud,uDisc,uHeadI,uSnow;
uniform sampler2D uGeo,uShade,uFar,uNear,uNoise,uSil;uniform highp sampler2DShadow uSM;uniform mat4 uSMm;uniform float uSMk;uniform vec4 uCar;
vec3 sky(vec3 d){float h=max(d.y,0.);vec2 a=normalize(d.xz+1e-5),b=normalize(uSun.xz+1e-5);float az=.5+.5*dot(a,b);
 vec3 c=mix(uHor,uZen,1.-exp(-h*3.6));c+=uGlow*exp(-h*7.)*(.12+.88*az*az*az);c+=uBelt*exp(-pow((h-.14)/.11,2.))*(1.-az);
 float s=max(dot(d,uSun),0.);c+=uSunCol*(pow(s,18.)*.045+pow(s,220.)*.12);return c;}
vec3 fogged(vec3 c,vec3 p){vec3 v=p-cameraPosition;float d=length(v);v/=d;float a=.00055,h0=cameraPosition.y-600.,h1=p.y-600.,dh=h1-h0;
 float k=abs(dh)<1.?exp(-a*h0):(exp(-a*h0)-exp(-a*h1))/(a*dh);float f=1.-exp(-d*uFogD*k*2.2);
 vec3 s=sky(normalize(vec3(v.x,max(v.y*.6+.035,.02),v.z)));return mix(c,s,f);}
float head(vec3 p,vec3 n){vec3 v=p-uHead;float d=length(v);v/=d;float c=dot(v,uHeadDir);return uHeadI*smoothstep(.80,.985,c)*max(dot(-v,n),0.)*900./(200.+d*d)*exp(-d*.004);}
float shade(vec2 p){return texture2D(uShade,p/24576.+.5).r;}
// тени елей и домов от солнца рядом с камерой, края размыты
float occl(vec3 p){if(uSMk<=0.)return 1.;vec3 q=(uSMm*vec4(p,1.)).xyz;vec2 e=abs(q.xy-.5);float f=smoothstep(.5,.40,max(e.x,e.y));if(f<=0.||q.z>=1.)return 1.;vec2 s=1./vec2(textureSize(uSM,0));float a=0.;
 a+=texture(uSM,vec3(q.xy+s*vec2(-.9,-.4),q.z));a+=texture(uSM,vec3(q.xy+s*vec2(.4,-.9),q.z));a+=texture(uSM,vec3(q.xy+s*vec2(.9,.4),q.z));a+=texture(uSM,vec3(q.xy+s*vec2(-.4,.9),q.z));return mix(1.,a*.25,f*uSMk);}
// тень самой машины: силуэт, спроецированный вдоль луча, с полутенью по дальности
float carSh(vec3 p){float t=(uCar.y-p.y)/max(uSun.y,.02);if(t<-1.||t>900.)return 1.;vec2 q=p.xz+uSun.xz*t-uCar.xz;float c=cos(uCar.w),s=sin(uCar.w);q=vec2(q.x*c-q.y*s,q.x*s+q.y*c)/vec2(6.4,8.4);float w=clamp(t*.0011,0.,.35);q/=1.+w;if(max(abs(q.x),abs(q.y))>.5)return 1.;return 1.-textureLod(uSil,q+.5,log2(1.+w*90.)).r*.92/(1.+w*2.);}
`;
export const GLSL = COMMON;
const mat = (vs, fs, o = {}) => new T.ShaderMaterial({ uniforms: { ...U, ...(o.uniforms || {}) }, vertexShader: vs, fragmentShader: COMMON + fs, ...Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'uniforms')) });

// ---------- время суток ----------
const C = h => new T.Color(h);
const KEYS = [ // высота солнца, зенит, горизонт, зарево, пояс, солнце, рассеянный, туман, экспозиция, звёзды, огни
  [-16, '#02060b', '#0a1726', '#05080c', '#000000', [.10, .14, .20], [.013, .021, .036], .9, 1.75, 1, 1],
  [-7, '#06182c', '#21405c', '#8a4426', '#1a1c2c', [.10, .14, .20], [.045, .073, .118], 1.1, 1.35, .55, 1],
  [-2, '#17345f', '#587093', '#e0713c', '#6a3f57', [.55, .22, .16], [.120, .165, .250], 1.2, 1.02, .06, .9],
  [2.2, '#24507f', '#8ea3bd', '#ff9550', '#c0708a', [3.3, 1.12, .60], [.190, .245, .360], 1.1, .74, 0, .55],
  [8, '#2f66a3', '#a9bfd6', '#ffc58a', '#c9a0a8', [3.7, 2.15, 1.30], [.250, .325, .460], .9, .56, 0, .12],
  [20, '#2c6ab4', '#b4cfe8', '#ffe9cf', '#c4d2e0', [3.6, 3.05, 2.45], [.290, .400, .570], .75, .43, 0, 0],
];
export function sunAt(hour) { // 46,23° с. ш., конец декабря; часы солнечные со сдвигом долготы
  const D = Math.PI / 180, dec = -23.3 * D, lat = 46.23 * D, H = (hour - 12.27) * 15 * D;
  const se = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), el = Math.asin(se);
  const e = -Math.cos(dec) * Math.sin(H), n = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H);
  const m = Math.hypot(e, n);
  return { el: el / D, dir: new T.Vector3(e / m * Math.cos(el), se, -n / m * Math.cos(el)) };
}
const WX = { clear: [1, .30, 1, 0], cloud: [1.5, .92, .42, 0], snow: [4.6, .98, .20, 1], rain: [3.6, .98, .22, .7], fog: [11, .98, .16, 0] };

export class World {
  constructor(renderer, tier) { this.r = renderer; this.tier = tier; this.scene = new T.Scene(); this.looks = new Map(); this.t = 0; }

  async load(get, step) {
    const [dem, val] = await Promise.all([get('data/dem.json'), get('data/valley.json')]);
    const b = await inflate(dem.z), H = this.H = new Float32Array(N * N), q = new Int32Array(N);
    for (let r = 0, i = 0; r < N; r++) { let a = 0; for (let c = 0; c < N; c++, i++) { const u = b[i] | b[i + N * N] << 8; q[c] = q[c] + (u >> 1 ^ -(u & 1)) | 0; a = a + q[c] & 65535; H[i] = a * .25; } }
    this.val = val; step?.('Рельеф');
    this.noise(); this.crags(); this.masks(); this.geo(); step?.('Снег и лес'); await 0;
    this.terrain(); this.dome(); this.mistLayers(); step?.('Склоны');
    this.houses(); this.lifts(); this.lamps(); this.trees(); this.flakes(); this.shadowPass(); step?.('Кампильо');
  }

  h(x, z) { // высота по той же сетке, что и рельеф
    let c = clamp(x / CELL + 512, 0, 1023.999), r = clamp(z / CELL + 512, 0, 1023.999); const i = c | 0, j = r | 0, H = this.H, k = j * N + i; c -= i; r -= j;
    return (H[k] * (1 - c) + H[k + 1] * c) * (1 - r) + (H[k + N] * (1 - c) + H[k + N + 1] * c) * r;
  }

  noise() { // бесшовный шум: четыре независимых поля с октавами
    const S = 256, d = new Uint8Array(S * S * 4), R = rng(7);
    for (let ch = 0; ch < 4; ch++) {
      const f = new Float32Array(S * S);
      for (let o = 0, n = 4 << (ch & 1), a = 1; n <= 128; n *= 2, a *= .55, o++) {
        const g = Float32Array.from({ length: n * n }, () => R());
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const u = x / S * n, v = y / S * n, i = u | 0, j = v | 0, s = ss(0, 1, u - i), t = ss(0, 1, v - j), i1 = (i + 1) % n, j1 = (j + 1) % n;
          f[y * S + x] += a * mix(mix(g[j * n + i], g[j * n + i1], s), mix(g[j1 * n + i], g[j1 * n + i1], s), t);
        }
      }
      let lo = 9, hi = -9; for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      f.forEach((v, i) => d[i * 4 + ch] = (v - lo) / (hi - lo) * 255);
    }
    this.nz = d;
    const t = new T.DataTexture(d, S, S); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; U.uNoise.value = t;
  }
  nAt(x, z, s, ch) { const i = (Math.floor(x / s * 256) & 255), j = (Math.floor(z / s * 256) & 255); return this.nz[(j * 256 + i) * 4 + ch] / 255; }

  crags() {
    const H = this.H, O = H.slice(), rg = (x, z, s, c) => 1 - Math.abs(this.nAt(x, z, s, c) * 2 - 1);
    for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) { const k = j * N + i, sx = (O[k + 2] - O[k - 2]) / 96, sz = (O[k + 2 * N] - O[k - 2 * N]) / 96, s = Math.hypot(sx, sz), a = ss(.62, 1.25, s) * ss(1900, 2250, O[k]); if (a < .01) continue; const x = i * CELL, z = j * CELL; H[k] += a * ((rg(x, z, 2600, 0) - .55) * 95 + (rg(x + 900, z, 1100, 1) - .5) * 46 + (this.nAt(x, z, 1536, 2) - .5) * 30); }
  }
  masks() {
    const { val } = this, mk = (S, cx, cz, span) => {
      const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }), k = S / span;
      g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.setTransform(k, 0, 0, k, (span / 2 - cx) * k, (span / 2 - cz) * k); g.lineCap = g.lineJoin = 'round'; return [c, g];
    }, line = (g, p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
    const draw = (S, cx, cz, span, soft) => {
      const [, g] = mk(S, cx, cz, span); g.globalCompositeOperation = 'lighter';
      const dr = (w, col, list) => { g.lineWidth = w; g.strokeStyle = col; for (const p of list) { line(g, p); g.stroke(); } };
      g.globalCompositeOperation = 'lighten';
      if (soft) dr(74, '#500', val.runs.map(r => r[3]));
      dr(soft ? 46 : 40, '#f00', val.runs.map(r => r[3])); dr(soft ? 26 : 16, '#a00', val.lifts.map(l => l[2]));
      dr(soft ? 14 : 6.5, '#00f', val.roads.map(r => r[1])); dr(soft ? 18 : 9, '#00f', val.roads.filter(r => r[0]).map(r => r[1]));
      g.fillStyle = '#0f0'; g.strokeStyle = soft ? '#0f0' : '#080'; g.lineWidth = soft ? 26 : 7;
      for (const [, p] of val.buildings) { line(g, p); g.closePath(); g.stroke(); g.fill(); }
      return g.getImageData(0, 0, S, S);
    };
    const S = this.tier ? 2048 : 1024, A = draw(S, 0, 0, HALF * 2, 1), d = A.data; this.FS = S;
    // лес: высота, крутизна, шум; вырубки под трассы, дороги и дома. Канал G освобождаем под него.
    const px = HALF * 2 / S;
    for (let j = 0, i = 0; j < S; j++) for (let k = 0; k < S; k++, i += 4) {
      const x = (k + .5) * px - HALF, z = (j + .5) * px - HALF, y = this.h(x, z), e = 26;
      const sl = Math.hypot(this.h(x + e, z) - this.h(x - e, z), this.h(x, z + e) - this.h(x, z - e)) / (2 * e), n = this.nAt(x, z, 5200, 1), m = this.nAt(x, z, 1500, 0);
      let f = ss(2020 + n * 190, 1830 + n * 190, y) * ss(1.35, .95, sl) * ss(.26, .42, m + ss(.10, .35, sl) * .30);
      f *= 1 - Math.max(ss(.25, .9, d[i] / 255), ss(.3, .7, d[i + 2] / 255), ss(.3, .7, d[i + 1] / 255));
      d[i + 3] = 255; const town = d[i + 1]; d[i + 1] = f * 255; d[i + 2] = town;
    }
    this.far = d;
    const B = draw(this.tier ? 2048 : 1024, -1000, 2100, 5200, 0);
    const tx = im => { const t = new T.DataTexture(new Uint8Array(im.data.buffer), im.width, im.height); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
    U.uFar.value = tx(A); U.uNear.value = tx(B); this.nearD = B.data; this.nearS = B.width;
  }
  forest(x, z) { const S = this.FS, i = clamp((x + HALF) / HALF / 2 * S | 0, 0, S - 1), j = clamp((z + HALF) / HALF / 2 * S | 0, 0, S - 1); return this.far[(j * S + i) * 4 + 1] / 255; }

  geo() {
    const S = 1024, H = this.H, d = new Uint16Array(S * S * 4), hf = T.DataUtils.toHalfFloat, bl = new Float32Array(N * N), tmp = new Float32Array(N * N), R = 7;
    for (let p = 0; p < 2; p++) { const a = p ? tmp : H, o = p ? bl : tmp, sx = p ? N : 1, sy = p ? 1 : N; for (let j = 0; j < N; j++) { let s = 0; for (let k = -R; k <= R; k++) s += a[j * sy + clamp(k, 0, N - 1) * sx]; for (let i = 0; i < N; i++) { o[j * sy + i * sx] = s / (2 * R + 1); s += a[j * sy + Math.min(N - 1, i + R + 1) * sx] - a[j * sy + Math.max(0, i - R) * sx]; } } }
    for (let j = 0, i = 0; j < S; j++) for (let k = 0; k < S; k++, i += 4) {
      const c = j * N + k, l = k ? c - 1 : c, u = j ? c - N : c, nx = (H[l] - H[c + 1]) / 48, nz = (H[u] - H[c + N]) / 48, m = Math.hypot(nx, 1, nz);
      d[i] = hf(nx / m); d[i + 1] = hf(nz / m); d[i + 2] = hf(clamp(.86 + (H[c] - bl[c]) / 105, .22, 1.12)); d[i + 3] = hf(H[c] / 4000);
    }
    const t = new T.DataTexture(d, S, S, T.RGBAFormat, T.HalfFloatType); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; U.uGeo.value = t;
  }

  bakeSun(dir) { // тени хребтов: луч к солнцу по сетке 48 м
    const S = 512, o = new Uint8Array(S * S), H = this.H, m = Math.hypot(dir.x, dir.z) || 1e-3, tg = dir.y / m, sx = dir.x / m * 2, sz = dir.z / m * 2, st = 48;
    for (let j = 0, i = 0; j < S; j++) for (let k = 0; k < S; k++, i++) {
      let x = k * 2, z = j * 2, h = H[z * N + x] + 4, w = 9; const h0 = h;
      for (let t = 1; t < 190; t++) { const g = 1 + (t >> 5); x += sx * g; z += sz * g; if (x < 0 || z < 0 || x > 1023 || z > 1023) break; h += st * g * tg; if (h > 3225) break; const v = (h - H[(z | 0) * N + (x | 0)]) / (h - h0 + 240 + t * 6); if (v < w) { w = v; if (w < -.09) break; } }
      o[i] = ss(-.05, .055, w) * 255;
    }
    const t = new T.DataTexture(o, S, S, T.RedFormat); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
  }

  terrain() {
    const M = 64, K = 16, grid = [], idx = [], id = new Map(), S = M + 1, H = this.H;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) grid.push(i * CELL, j * CELL, 0);
    const edge = []; for (let s = 0; s < 4; s++) for (let i = 0; i < S; i++) { const [a, b] = [[i, 0], [M, i], [M - i, M], [0, M - i]][s]; edge.push([a, b]); grid.push(a * CELL, b * CELL, 1); }
    const ga = new T.BufferAttribute(new Float32Array(grid), 3), lod = [1, 2, 4, 8].map(s => {
      const a = []; for (let j = 0; j < M; j += s) for (let i = 0; i < M; i += s) { const p = j * S + i, q = p + s, r = p + s * S, t = r + s; ((i / s + j / s) & 1) ? a.push(p, r, q, q, r, t) : a.push(p, r, t, p, t, q); }
      for (let e = 0; e < 4; e++) for (let i = 0; i < M; i += s) { const k = S * S + e * S + i, [x0, y0] = edge[e * S + i], [x1, y1] = edge[e * S + i + s], p = y0 * S + x0, q = y1 * S + x1; a.push(p, q, k, q, k + s, k); }
      return new T.BufferAttribute(new Uint16Array(a), 1);
    });
    const m = this.landMat = mat(`attribute vec3 grid;attribute float hgt;varying vec3 p;void main(){p=vec3(modelMatrix[3][0]+grid.x,hgt-grid.z*90.,modelMatrix[3][2]+grid.y);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, /* glsl */`
varying vec3 p;
void main(){vec2 uv=(p.xz+12.)/24576.+.5;vec4 G=texture2D(uGeo,uv);vec3 V=cameraPosition-p;float D=length(V);V/=D;
 vec4 a=texture2D(uNoise,p.xz/1900.),b=texture2D(uNoise,p.xz/310.+.3),c=texture2D(uNoise,p.xz/47.);
 vec3 n=vec3(G.r,0.,G.g);n.y=sqrt(max(1.-dot(n.xz,n.xz),.02));float sl=1.-n.y;
 vec4 M=texture2D(uFar,p.xz/24576.+.5);vec2 q=(p.xz-vec2(-1000.,2100.))/5200.+.5;float inn=smoothstep(.5,.47,max(abs(q.x-.5),abs(q.y-.5)));vec4 L=texture2D(uNear,q);
 float piste=mix(M.r,L.r,inn),road=mix(0.,L.b,inn),pad=mix(0.,L.g,inn),wood=M.g;
 float rough=1.-smoothstep(.3,.9,piste);
 // мелкий рельеф, которого нет в сетке 24 м
 vec2 dn=(b.xy-.5)*.42*(.25+sl*2.4)*rough+(c.xy-.5)*.20*exp(-D/900.)*(.3+rough);n=normalize(n+vec3(dn.x,0.,dn.y));
 float nr=exp(-D/170.);if(nr>.02){vec2 wq=vec2(dot(p.xz,vec2(.86,.51)),dot(p.xz,vec2(-.51,.86)));vec4 s1=texture2D(uNoise,wq/vec2(9.,37.)),s2=texture2D(uNoise,p.xz/3.1);vec2 dd=((s1.xy-.5)*.42+(s2.xy-.5)*.20)*nr*(.25+.75*rough);float gr=dot(p.xz,vec2(.8,.6))*5.2;dd+=vec2(.8,.6)*cos(gr)*.055*nr*(1.-rough);n=normalize(n+vec3(dd.x,0.,dd.y));}
 float rk=smoothstep(.235,.40,sl+(a.g-.5)*.16+(b.b-.5)*.20)*rough;
 vec2 wall=vec2(p.x*.7+p.z*.7,p.y);vec4 w1=texture2D(uNoise,wall/vec2(620.,900.)),w2=texture2D(uNoise,wall/vec2(150.,310.)+.4);
 float ledge=texture2D(uNoise,vec2(p.y/330.+a.r*.6+w1.g*.12,(p.x-p.z)/2600.)).g;
 vec3 rock=mix(vec3(.155,.135,.13),vec3(.46,.395,.345),w1.r*.45+w2.g*.35+ledge*.25);rock=mix(rock,vec3(.42,.30,.235),smoothstep(.6,.85,w1.b)*.45);
 rk*=1.-.92*smoothstep(.56,.70,ledge*.55+w2.r*.40+(n.y-.45)*.55);vec2 rn=(w1.rb-.5)*.7+(w2.gr-.5)*.8;n=normalize(n+vec3(rn.x,(w2.b-.5)*.5,rn.y)*rk);
 vec3 snow=vec3(.86,.90,.96)*(.93+.10*b.r);vec3 col=mix(snow,rock,rk);
 float groom=.5+.5*sin(dot(p.xz,vec2(.8,.6))*5.2);col=mix(col,vec3(.93,.955,.985)-.035*groom*exp(-D/160.),smoothstep(.4,.9,piste));
 // дальний лес пятном, ближний рисуют деревья
 float speck=texture2D(uNoise,p.xz/120.).a,near=smoothstep(380.,1500.,D);float w=smoothstep(.12,.55,wood+(speck-.5)*.8)*mix(.42,1.,near);
 vec3 tree=mix(vec3(.020,.036,.032),vec3(.20,.24,.27),smoothstep(.50,.95,c.b*.5+speck*.6)*.55);col=mix(col,tree,w*.94);
 col=mix(col,mix(vec3(.075,.08,.09),vec3(.42,.45,.5),smoothstep(.45,.7,c.r)),smoothstep(.35,.75,road)*.86);col*=1.-.35*smoothstep(.3,.9,pad);
 float ao=min(G.b,1.05)*(1.-.45*w),sh=shade(p.xz)*occl(p+n*.35)*carSh(p);float nl=max(dot(n,uSun),0.);nl=mix(nl,max(dot(n,uSun)*.6+.4,0.)*.55,(1.-rk)*.28);
 vec3 li=uSunCol*nl*sh*mix(1.,.72,w)+uAmb*(.55+.75*n.y)*ao*1.35+uSunCol*.045*(1.-n.y)*sh;
 vec3 o=col*li;
 vec3 hv=normalize(uSun+V);o+=uSunCol*sh*(1.-rk)*(1.-w)*pow(max(dot(n,hv),0.),42.)*.10;
 if(nr>.05){vec2 gq=p.xz*9.;vec2 gi=floor(gq);vec3 gh=fract(sin(vec3(dot(gi,vec2(127.1,311.7)),dot(gi,vec2(269.5,183.3)),dot(gi,vec2(419.2,371.9))))*43758.5);vec3 gn=normalize(n+(gh-.5)*1.3);float gl=pow(max(dot(gn,hv),0.),220.)*smoothstep(.45,.1,length(fract(gq)-.5));o+=uSunCol*sh*gl*2.6*(1.-w)*(1.-rk)*exp(-D/38.);}
 float trk=smoothstep(.965,1.,sin(dot(p.xz,vec2(.55,.83))*2.1+a.r*30.+sin(dot(p.xz,vec2(-.83,.55))*.11)*5.))*(1.-rough)*exp(-D/240.);o*=1.-.13*trk;
 o+=col*vec3(1.,.62,.30)*uTown*(smoothstep(.02,.5,M.b)*.16+smoothstep(.1,.8,road)*.10);
 o+=col*vec3(1.,.97,.9)*head(p,n);
 gl_FragColor=vec4(fogged(o,p),1.);}`);
    this.chunks = [];
    for (let cz = 0; cz < K; cz++) for (let cx = 0; cx < K; cx++) {
      const h = new Float32Array(S * S + 4 * S); let lo = 1e9, hi = -1e9;
      for (let j = 0, i = 0; j < S; j++) for (let k = 0; k < S; k++, i++) { const v = h[i] = H[(cz * M + j) * N + cx * M + k]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      edge.forEach(([a, b], i) => h[S * S + i] = h[b * S + a]);
      const g = new T.BufferGeometry(); g.setAttribute('grid', ga); g.setAttribute('hgt', new T.BufferAttribute(h, 1)); g.setIndex(lod[2]);
      const W = M * CELL; g.boundingSphere = new T.Sphere(new T.Vector3(W / 2, (lo + hi) / 2, W / 2), Math.hypot(W * .71, (hi - lo) / 2 + 90));
      const o = new T.Mesh(g, m); o.position.set(cx * W - HALF, 0, cz * W - HALF); o.updateMatrixWorld(); o.matrixAutoUpdate = false; o.userData.c = [cx * W - HALF + W / 2, cz * W - HALF + W / 2]; this.scene.add(o); this.chunks.push(o);
    }
    this.lod = lod;
  }

  dome() {
    const m = mat(`varying vec3 d;void main(){d=position;vec4 q=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*1000.,1.);gl_Position=q.xyww;}`, /* glsl */`
varying vec3 d;
void main(){vec3 v=normalize(d);vec3 c=sky(vec3(v.x,max(v.y,.0),v.z));
 if(v.y>.0){float s=dot(v,uSun);c+=uSunCol*uDisc*smoothstep(.99990,.99997,s)*14.;
  vec2 q=v.xz/(v.y+.10);float t=uTime*.0016;vec2 w=vec2(texture2D(uNoise,q*.045+t).r,texture2D(uNoise,q*.045+.4-t).g)-.5;
  float f=texture2D(uNoise,vec2(q.x*.055,q.y*.16)+w*.30+t).r*.60+texture2D(uNoise,vec2(q.x*.15,q.y*.38)+w*.55+t*2.).g*.30+texture2D(uNoise,q*.7+w).b*.10;
  float k=smoothstep(1.-uCloud*.86,1.-uCloud*.86+.30,f)*smoothstep(.015,.20,v.y);
  float az=.5+.5*dot(normalize(v.xz),normalize(uSun.xz));
  vec3 lit=uHor*.55+uAmb*.9+uGlow*(.10+.85*az)*.75+uBelt*(1.-az)*.55+uSunCol*(.035+.13*pow(max(s,0.),6.));c=mix(c,lit*(.72+.55*f),k*.86);
  if(uStars>0.){vec3 g=floor(v*230.);float r=fract(sin(dot(g,vec3(12.9,78.2,37.7)))*43758.5);vec3 l=fract(v*230.)-.5;c+=vec3(.85,.92,1.)*uStars*(1.-k)*step(.9975,r)*smoothstep(.42,.0,length(l))*(.5+2.5*fract(r*917.))*smoothstep(0.,.25,v.y);}
 }
 gl_FragColor=vec4(c,1.);}`, { side: T.BackSide, depthWrite: false });
    const o = this.sky = new T.Mesh(new T.SphereGeometry(1, 48, 24), m); o.frustumCulled = false; o.renderOrder = 5; this.scene.add(o); this.skyMat = m;
  }

  mistLayers() { // инверсия: слой облаков в долине, мягко касается склонов
    const g = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.mist = new T.Group();
    const m = i => mat(`uniform float uK,uMistY;varying vec3 p;void main(){p=vec3(position.x*26000.+cameraPosition.x*.0,uMistY+uK*46.,position.z*26000.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, /* glsl */`
uniform float uK,uMist;varying vec3 p;
void main(){float y=texture2D(uGeo,p.xz/24576.+.5).a*4000.;float t=uTime*2.2;vec2 q=p.xz+vec2(t,t*.4);
 float a=texture2D(uNoise,q/5200.).r,b=texture2D(uNoise,q/1700.+a*.2).g,c=texture2D(uNoise,q/520.-uK*.07).b,f=a*.45+b*.38+c*.17;
 float k=smoothstep(.0,210.,p.y-y)*smoothstep(uK*.052+.30,uK*.052+.50,f+.14)*uMist;float D=length(p-cameraPosition);k*=smoothstep(.004,.075,abs(p.y-cameraPosition.y)/D)*smoothstep(30.,420.,D)*smoothstep(12500.,9000.,max(abs(p.x),abs(p.z)));
 vec3 col=(uSunCol*shade(p.xz)*(.16+.26*f)+uAmb*(1.05+.5*uK*.2)+uGlow*.05)*(.74+.42*f);
 gl_FragColor=vec4(fogged(col,p),k*.62);}`, { uniforms: { uK: { value: i } }, transparent: true, depthWrite: false, side: T.DoubleSide });
    for (let i = 0; i < (this.tier ? 5 : 3); i++) { const o = new T.Mesh(g, m(i)); o.frustumCulled = false; o.renderOrder = 10 + i; this.mist.add(o); }
    this.scene.add(this.mist);
  }

  houses() {
    const cells = new Map(), R = rng(11); this.homes = [];
    for (const [h, p] of this.val.buildings) {
      const n = p.length / 2; let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += p[2 * i] / n; cz += p[2 * i + 1] / n; }
      if (Math.hypot(cx - 552, cz - 2928) < 170) continue; // здесь наша площадка
      // прямоугольник по самой длинной стороне
      let L = 0, a = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = p[2 * j] - p[2 * i], dz = p[2 * j + 1] - p[2 * i + 1], l = Math.hypot(dx, dz); if (l > L) { L = l; a = Math.atan2(dz, dx); } }
      const c = Math.cos(a), s = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < n; i++) { const x = p[2 * i] - cx, z = p[2 * i + 1] - cz, u = x * c + z * s, v = -x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const ox = cx + (u0 + u1) / 2 * c - (v0 + v1) / 2 * s, oz = cz + (u0 + u1) / 2 * s + (v0 + v1) / 2 * c, w = Math.max(5, u1 - u0) / 2, d = Math.max(4.5, v1 - v0) / 2;
      let y = 1e9, yt = -1e9; for (const [q, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const g = this.h(ox + q * w * c - e * d * s, oz + q * w * s + e * d * c); y = Math.min(y, g); yt = Math.max(yt, g); }
      const H = Math.max(4.5, h * .95) + Math.min(3, (yt - y) * .5), key = Math.floor(ox / 900) + ',' + Math.floor(oz / 900); if (!cells.has(key)) cells.set(key, []);
      const o = { x: ox, z: oz, w, d, c, s, y, H, sd: R() }; cells.get(key).push(o); this.homes.push(o);
    }
    const m = mat(`attribute vec4 info;varying vec3 p,n;varying vec4 k;void main(){p=position;n=normal;k=info;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, /* glsl */`
varying vec3 p,n;varying vec4 k;
void main(){vec3 N=normalize(n);float sh=shade(p.xz)*occl(p+uSun*.8+N*.5);float D=length(p-cameraPosition);vec3 col,em=vec3(0.);
 float nl=max(dot(N,uSun),0.);
 if(k.w>1.5){col=mix(vec3(.88,.91,.96),vec3(.16,.12,.10),smoothstep(.2,.0,k.y)*.8);nl=nl*.8+.12;}
 else{float fl=k.y/2.9,r=fract(k.z*57.3);vec3 wood=mix(vec3(.17,.095,.055),vec3(.32,.19,.11),fract(k.z*13.7))*(.78+.35*texture2D(uNoise,vec2(k.x*.02,k.y*.9)).g),pl=mix(vec3(.66,.62,.55),vec3(.55,.47,.38),r);
  col=mix(pl,wood,smoothstep(1.02,1.06,fl)*step(.22,r));
  vec2 g=vec2(k.x/2.5,fl),c=fract(g);vec2 id=floor(g);float hw=fract(sin(dot(vec3(id,k.z*91.),vec3(12.98,78.23,37.71)))*43758.5);
  float win=step(.28,c.x)*step(c.x,.72)*step(.30,c.y)*step(c.y,.78)*step(.05,k.w);float fr=step(.22,c.x)*step(c.x,.78)*step(.25,c.y)*step(c.y,.83)*step(.05,k.w);
  float bal=step(.90,c.y)*step(1.,fl)*step(.4,r);col=mix(col,wood*.55,bal*.8);
  col=mix(col,vec3(.85,.83,.78),fr*.5);vec3 gl=mix(vec3(.04,.055,.075),sky(reflect(normalize(p-cameraPosition),N))*.55,.55);col=mix(col,gl/(uAmb*1.4+.05)*.5,win);
  float on=step(1.-uTown*.62,hw);vec3 warm=mix(vec3(1.,.56,.22),vec3(1.,.78,.48),fract(hw*7.3));em=win*on*warm*uTown*(1.1+1.6*fract(hw*31.))*mix(1.,1.5,smoothstep(300.,1800.,D));
  col*=mix(.55,1.,smoothstep(0.,3.,k.y));}
 vec3 o=col*(uSunCol*nl*sh+uAmb*(.8+.5*N.y)*1.25+vec3(1.,.6,.3)*uTown*.07+head(p,N))+em;gl_FragColor=vec4(fogged(o,p),1.);}`, { side: T.DoubleSide });
    this.town = new T.Group();
    for (const L of cells.values()) {
      const P = [], Q = [], K = [], I = []; const add = (vs, nr, ks) => { const b = P.length / 3; for (const v of vs) P.push(...v); for (const k of ks) K.push(...k); for (let i = 0; i < vs.length; i++) Q.push(...nr); for (let i = 2; i < vs.length; i++) I.push(b, b + i - 1, b + i); };
      for (const o of L) {
        const { x, z, c, s, sd } = o, big = o.H > 13 && Math.min(o.w, o.d) > 9, along = o.w >= o.d, w = along ? o.w : o.d, d = along ? o.d : o.w, C = along ? c : -s, S = along ? s : c, D = along ? -s : -c, E = along ? c : -s;
        const pt = (u, y, v) => [x + u * C + v * D, y, z + u * S + v * E], nm = (u, v, y = 0) => { const l = Math.hypot(u, v, y); return [(u * C + v * D) / l, y / l, (u * S + v * E) / l]; };
        const y0 = o.y - 3, y1 = o.y + o.H, rise = big ? d * .34 : d * .52, ov = big ? 1 : 1.5, wl = (a, b, len, nr, gab) => { add([pt(a[0], y0, a[1]), pt(b[0], y0, b[1]), pt(b[0], y1, b[1]), pt(a[0], y1, a[1])], nr, [[0, -3, sd, 1], [len, -3, sd, 1], [len, o.H, sd, 1], [0, o.H, sd, 1]]); if (gab) add([pt(a[0], y1, a[1]), pt(b[0], y1, b[1]), pt((a[0] + b[0]) / 2, y1 + rise, (a[1] + b[1]) / 2)], nr, [[0, o.H, sd, 1], [len, o.H, sd, 1], [len / 2, o.H + rise, sd, 1]]); };
        wl([-w, -d], [w, -d], 2 * w, nm(0, -1)); wl([w, d], [-w, d], 2 * w, nm(0, 1)); wl([w, -d], [w, d], 2 * d, nm(1, 0), 1); wl([-w, d], [-w, -d], 2 * d, nm(-1, 0), 1);
        const e = ov * rise / d, W = w + ov, T_ = .55; for (const q of [-1, 1]) {
          const lo = y1 - e, hi = y1 + rise, nr = nm(0, q * rise, d);
          add([pt(-W, lo + T_, q * (d + ov)), pt(W, lo + T_, q * (d + ov)), pt(W, hi + T_, 0), pt(-W, hi + T_, 0)], nr, [[0, 1, sd, 2], [0, 1, sd, 2], [0, 1, sd, 2], [0, 1, sd, 2]]);
          add([pt(-W, lo - .1, q * (d + ov)), pt(W, lo - .1, q * (d + ov)), pt(W, lo + T_, q * (d + ov)), pt(-W, lo + T_, q * (d + ov))], nm(0, q), [[0, 0, sd, 2], [0, 0, sd, 2], [0, .5, sd, 2], [0, .5, sd, 2]]);
          for (const f of [-1, 1]) add([pt(f * W, lo - .1, q * (d + ov)), pt(f * W, lo + T_, q * (d + ov)), pt(f * W, hi + T_, 0), pt(f * W, hi - .1, 0)], nm(f, 0), [[0, 0, sd, 2], [0, .5, sd, 2], [0, .5, sd, 2], [0, 0, sd, 2]]);
        }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(Q, 3)); g.setAttribute('info', new T.Float32BufferAttribute(K, 4)); g.setIndex(I); g.computeBoundingSphere();
      const o = new T.Mesh(g, m); o.matrixAutoUpdate = false; this.town.add(o);
    }
    this.scene.add(this.town);
  }

  lifts() {
    const P = [], pyl = [], cab = []; this.cabs = [];
    for (const [name, kind, p] of this.val.lifts) {
      const n = p.length / 2; let len = 0; const pts = []; for (let i = 0; i < n; i++) { if (i) len += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); pts.push([p[2 * i], p[2 * i + 1], len]); }
      if (len < 150) continue; const at = d => { let i = 1; while (i < n - 1 && pts[i][2] < d) i++; const a = pts[i - 1], b = pts[i], t = clamp((d - a[2]) / (b[2] - a[2] || 1)); return [mix(a[0], b[0], t), mix(a[1], b[1], t)]; };
      const k = Math.max(2, Math.round(len / 130)), S = []; for (let i = 0; i <= k; i++) { const [x, z] = at(len * i / k); S.push([x, this.h(x, z) + (i % k ? 15 : 7), z]); }
      const dx = S[k][0] - S[0][0], dz = S[k][2] - S[0][2], l = Math.hypot(dx, dz), nx = -dz / l * 2.6, nz = dx / l * 2.6, sg = kind === 'gondola' ? 1 : 0;
      for (let i = 0; i <= k; i++) { pyl.push([...S[i], Math.atan2(dx, dz)]); if (i < k) for (const q of [-1, 1]) for (let j = 0; j < 4; j++) for (const u of [j / 4, (j + 1) / 4]) P.push(mix(S[i][0], S[i + 1][0], u) + nx * q, mix(S[i][1], S[i + 1][1], u) - 16 * u * (1 - u), mix(S[i][2], S[i + 1][2], u) + nz * q); }
      const c = Math.min(30, Math.round(len / (sg ? 95 : 60))); for (let i = 0; i < c * 2; i++) this.cabs.push({ S, k, u: i / (c * 2), nx, nz, sp: (sg ? 5.5 : 4.2) / (2 * len), sg, a: Math.atan2(dx, dz) });
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    const lm = mat(`varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, `varying vec3 p;void main(){float D=length(p-cameraPosition);gl_FragColor=vec4(fogged(vec3(.05)+uAmb*.08,p),smoothstep(2600.,500.,D)*.8);}`, { transparent: true, depthWrite: false });
    this.scene.add(new T.LineSegments(g, lm));
    const im = (geo, n, col, em) => { const m = mat(`varying vec3 p,n;void main(){vec4 w=instanceMatrix*vec4(position,1.);p=w.xyz;n=mat3(instanceMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*w;}`, `varying vec3 p,n;uniform vec3 uC,uE;void main(){vec3 N=normalize(n);vec3 o=uC*(uSunCol*max(dot(N,uSun),0.)*shade(p.xz)+uAmb*(1.+.4*N.y)+head(p,N))+uE*uTown;gl_FragColor=vec4(fogged(o,p),1.);}`, { uniforms: { uC: { value: C(col) }, uE: { value: C(em) } } }); const o = new T.InstancedMesh(geo, m, n); o.frustumCulled = false; this.scene.add(o); return o; };
    const pole = new T.CylinderGeometry(.35, .6, 26, 6).translate(0, -13, 0), arm = new T.BoxGeometry(6.4, .5, .7), q = [pole, arm].map(g => g.toNonIndexed()), pg = new T.BufferGeometry(); for (const a of ['position', 'normal']) pg.setAttribute(a, new T.Float32BufferAttribute([...q[0].attributes[a].array, ...q[1].attributes[a].array], 3));
    const po = im(pg, pyl.length, '#6d747c', '#000'), o = new T.Object3D(); pyl.forEach(([x, y, z, a], i) => { o.position.set(x, y, z); o.rotation.y = a; o.updateMatrix(); po.setMatrixAt(i, o.matrix); });
    this.gond = im(new T.CapsuleGeometry(1.05, .9, 3, 8).scale(1, 1, 1.05), this.cabs.length, '#b9372c', '#ffb066');
  }
  moveCabs(t) {
    const o = this._o ??= new T.Object3D(); this.cabs.forEach((c, i) => {
      let u = (c.u + t * c.sp) % 1, b = u < .5 ? u * 2 : 2 - u * 2, q = u < .5 ? 1 : -1; const f = Math.min(c.k - .0001, b * c.k), j = f | 0, v = f - j, A = c.S[j], B = c.S[j + 1];
      o.position.set(mix(A[0], B[0], v) + c.nx * q, mix(A[1], B[1], v) - 16 * v * (1 - v) - 3.2, mix(A[2], B[2], v) + c.nz * q); o.rotation.y = c.a; o.scale.setScalar(c.sg ? 1 : .62); o.updateMatrix(); this.gond.setMatrixAt(i, o.matrix);
    }); this.gond.instanceMatrix.needsUpdate = true;
  }

  lamps() {
    const P = [], K = [], R = rng(5);
    for (const [k, p] of this.val.roads) { let acc = R() * 38; for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz); while (acc < l) { const x = p[i - 2] + dx * acc / l - dz / l * 4, z = p[i - 1] + dz * acc / l + dx / l * 4; const S = this.FS, a = (((z + HALF) / HALF / 2 * S | 0) * S + ((x + HALF) / HALF / 2 * S | 0)) * 4; let near = 0; for (const [u, v] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) near = Math.max(near, this.far[a + (v * S + u) * 4 + 2] || 0); if (near > 90 || k) { P.push(x, this.h(x, z) + 6, z); K.push(R()); } acc += 38; } acc -= l; } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('k', new T.Float32BufferAttribute(K, 1));
    const m = mat(`attribute float k;uniform float uTown,uPx;varying float v;varying vec3 p;void main(){p=position;vec4 q=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;v=k;gl_PointSize=uTown<.05?0.:clamp(uPx*5.5/-q.z,2.,42.);}`, `varying float v;varying vec3 p;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;float a=exp(-r*7.)+.10*(1.-r);vec3 c=mix(vec3(1.,.62,.28),vec3(1.,.86,.66),step(.8,v));gl_FragColor=vec4(c*a*uTown*1.9*exp(-length(p-cameraPosition)*uFogD*1.4),0.);}`, { uniforms: { uPx: this.px = { value: 900 } }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor });
    const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 20; this.scene.add(o);
  }

  branch() { // еловая лапа: стебель, веточки, хвоя, снег сверху. R яркость, G снег, A форма
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), R = rng(41); g.clearRect(0, 0, S, S); g.lineCap = 'round';
    const L = (x0, y0, x1, y1, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }, twig = (x, y, a, l, d) => { const n = Math.ceil(l / 3.2); for (let i = 0; i < n; i++) { const u = i / n, px = x + Math.cos(a) * l * u, py = y + Math.sin(a) * l * u, k = (13 - 6 * u) * (d ? .8 : 1.1); for (const s of [-1, 1]) { const b = a + s * (.75 + R() * .35), e = 120 + R() * 120 | 0; L(px, py, px + Math.cos(b) * k, py + Math.sin(b) * k, 2.5, `rgba(${e},0,0,1)`); } } L(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, d ? 2 : 4, 'rgba(70,0,0,1)'); };
    for (let i = 0; i < 13; i++) { const u = i / 13, x = 10 + u * 218, l = (96 - 66 * u) * (.85 + R() * .3); for (const s of [-1, 1]) twig(x, 128, s * (1.05 - .35 * u), l, 1); } twig(4, 128, 0, 240, 0);
    const im = g.getImageData(0, 0, S, S), d = im.data; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = (y * S + x) * 4, n = this.nAt(x * 3, y * 3, 256, 1), q = 1 - Math.abs(y / S - .5) * 1.5; d[k + 1] = 255 * ss(.36, .62, n * .75 + q * .22) * (d[k + 3] > 40 ? 1 : 0); d[k + 2] = 0; } g.putImageData(im, 0, 0);
    const t = new T.CanvasTexture(c); t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
  }
  trees() { // ели вокруг камеры: вблизи с настоящими лапами, дальше конусами
    const geo = (P, K, Uv, n) => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('nk', new T.Float32BufferAttribute(K, 4)); if (Uv) g.setAttribute('uv', new T.Float32BufferAttribute(Uv, 2)); g.setAttribute('at', new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage)); g.instanceCount = 0; return g; };
    const cone = (P, K, seg, r, y0, y1, k, U_) => { for (let i = 0; i < seg; i++) { const a = i / seg * 6.2832, b = (i + 1) / seg * 6.2832, m = (a + b) / 2, z = 1 + .16 * Math.sin(i * 2.4 + y0 * 9), z1 = 1 + .16 * Math.sin((i + 1) % seg * 2.4 + y0 * 9); P.push(0, y1, 0, Math.cos(b) * r * z1, y0, Math.sin(b) * r * z1, Math.cos(a) * r * z, y0, Math.sin(a) * r * z); const q = [Math.cos(m), .42, Math.sin(m)]; K.push(...q, 1, ...q, 0, ...q, 0); U_?.push(-1, 0, -1, 0, -1, 0); } };
    const far = n => { const P = [], K = []; cone(P, K, 6, .20, .05, .55, 0); cone(P, K, 6, .15, .30, .80, 0); cone(P, K, 5, .09, .58, 1, 0); return geo(P, K, null, n); };
    const near = n => { // мутовки лап по спирали
      const P = [], K = [], Q = [], R = rng(3); cone(P, K, 6, .085, .03, .93, 0, Q); cone(P, K, 5, .016, -.02, .2, 0, Q); const M = this.tier ? 11 : 8; for (let j = 0; j < M; j++) { const y = .10 + .80 * (j / (M - 1)) ** .92, r = (.225 * (1 - y) ** .80 + .022), n = Math.max(4, Math.round((this.tier ? 8 : 6) - j * .32)); for (let i = 0; i < n; i++) { const a = j * 2.4 + i / n * 6.2832 + R() * .35, l = r * (.86 + R() * .3), w = l * .52, dr = .10 + (1 - y) * .16 + R() * .05, c = Math.cos(a), s = Math.sin(a), y0 = y + .018, y1 = y0 - l * (.35 + dr * 2.0), up = [c * .45, .9, s * .45], v = [[-s * -w * .55, y0, c * -w * .55, 0, 0], [-s * w * .55, y0, c * w * .55, 0, 1], [c * l - s * w, y1, s * l + c * w, 1, 1], [c * l + s * w, y1, s * l - c * w, 1, 0]]; for (const k of [0, 1, 2, 0, 2, 3]) { const q = v[k]; P.push(q[0], q[1], q[2]); K.push(...up, .25 + q[3] * .75); Q.push(q[3], q[4]); } } } return geo(P, K, Q, n); };
    const vs = A => `attribute vec4 nk,at;${A ? 'varying vec2 u;' : ''}varying vec3 p,n;varying float k,v;uniform float uTime;void main(){float s=at.w;v=fract(at.x*.37+at.z*.73);float a=v*6.28;mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));vec3 q=position;q.xz=R*q.xz*(1.+.35*(v-.5));q*=s;q.x+=sin(uTime*1.1+at.x)*.012*q.y*position.y;p=q+at.xyz;n=normalize(vec3(R*nk.xz,nk.y).xzy);k=nk.w;${A ? 'u=uv;q.y+=sin(uTime*1.7+at.z+nk.x*9.)*.03*k;' : ''}gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
    const light = 'vec3 o=col*(uSunCol*(max(dot(N,uSun),0.)*.72+.10+.22*pow(max(dot(normalize(p-cameraPosition),uSun),0.),6.))*shade(p.xz)*occl(p+uSun*2.2)+uAmb*(.55+.8*N.y)*(.45+.8*k)*1.3+head(p,N)*1.2);gl_FragColor=vec4(fogged(o,p),1.);';
    const m = mat(vs(0), `varying vec3 p,n;varying float k,v;void main(){vec3 N=normalize(n);float sn=smoothstep(.18,.62,k+(texture2D(uNoise,p.xz*.31+p.y*.17).r-.5)*.9)*(.35+.5*v);vec3 col=mix(vec3(.018,.040,.032)*(1.+v),vec3(.70,.76,.84),sn*.75);${light}}`);
    const mn = mat(vs(1), `varying vec3 p,n;varying vec2 u;varying float k,v;uniform sampler2D uBr;void main(){vec3 N=normalize(n);vec3 col;if(u.x<0.){col=vec3(.010,.018,.014);}else{vec4 t=texture2D(uBr,u);float a=(t.a-.42)/max(fwidth(t.a),.02)+.5;if(a<.02)discard;float lod=length(fwidth(u));float sn=smoothstep(.25,.75,t.g)*(.35+.65*v)*(.55+.45*k)*(gl_FrontFacing?1.:.35);col=mix(vec3(.030,.062,.044)*(.55+1.5*t.r)*(1.+.5*v),vec3(.74,.80,.88),clamp(sn+lod*2.*v,0.,.9));if(!gl_FrontFacing)N.y*=.3;vec3 o=col*(uSunCol*(max(dot(N,uSun),0.)*.66+.10+.30*pow(max(dot(normalize(p-cameraPosition),uSun),0.),5.))*shade(p.xz)*occl(p+uSun*1.6)+uAmb*(.55+.8*N.y)*(.35+.8*k)*1.25+head(p,N)*1.2);gl_FragColor=vec4(fogged(o,p),clamp(a,0.,1.));return;}${light}}`, { uniforms: { uBr: { value: this.branch() } }, side: T.DoubleSide }); mn.alphaToCoverage = true;
    const cap = this.tier ? [2400, 26000] : [620, 7500]; this.tr = cap.map((n, i) => { const g = i ? far(n) : near(n), o = new T.Mesh(g, i ? m : mn); o.frustumCulled = false; this.scene.add(o); return { g, n, o }; });
    this.cells = new Map(); this.treeAt = [1e9, 1e9];
  }
  shadowPass() { // карта теней от солнца: ели и дома, обновляется по мере движения
    const S = this.tier ? 2048 : 1024, rt = this.smRT = new T.WebGLRenderTarget(S, S, { depthTexture: new T.DepthTexture(S, S, T.UnsignedIntType) }), d = rt.depthTexture; d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; this.r.initRenderTarget(rt); U.uSM.value = d; this.smS = S;
    const sc = this.smScene = new T.Scene(), fs = 'void main(){gl_FragColor=vec4(1.);}', tm = new T.ShaderMaterial({ vertexShader: 'attribute vec4 at;void main(){float s=at.w,v=fract(at.x*.37+at.z*.73),a=v*6.28;mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));vec3 q=position;q.xz=R*q.xz*(1.+.35*(v-.5))*.92;gl_Position=projectionMatrix*viewMatrix*vec4(q*s+at.xyz,1.);}', fragmentShader: fs, side: T.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 }), hm = new T.ShaderMaterial({ vertexShader: 'void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: fs, side: T.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 });
    const src = this.tr[1].g; this.smT = this.tr.map(t => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', src.attributes.position); g.setAttribute('at', t.g.attributes.at); g.instanceCount = 0; const o = new T.Mesh(g, tm); o.frustumCulled = false; sc.add(o); return g; });
    for (const o of this.town.children) { const q = new T.Mesh(o.geometry, hm); q.matrixAutoUpdate = false; sc.add(q); } this.smC = new T.OrthographicCamera(-1, 1, 1, -1, 1, 6000); this.smAt = null;
  }
  shadows(cam) {
    const L = this.L; if (!L) return; const H = this.tier ? 430 : 260, p = cam.position, f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize(), c = new T.Vector3(p.x + f.x * H * .5, 0, p.z + f.z * H * .5); c.y = this.h(c.x, c.z); const k = L.key; if (this.smAt && this.smK === k && this.smN === this.treeAt[0] + this.treeAt[1] && this.smAt.distanceTo(c) < H * .12) return; this.smAt = c.clone(); this.smK = k; this.smN = this.treeAt[0] + this.treeAt[1];
    const C = this.smC, sun = L.sun, up = Math.abs(sun.y) > .95 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0); C.left = -H; C.right = H; C.top = H * .9; C.bottom = -H * .9; C.position.copy(c).addScaledVector(sun, 3000); C.up.copy(up); C.lookAt(c); C.updateMatrixWorld(); C.updateProjectionMatrix();
    // привязка к сетке текселей, чтобы край тени не дрожал
    const t = 2 * H / this.smS, q = C.position.clone().applyMatrix4(new T.Matrix4().extractRotation(C.matrixWorldInverse)), dx = q.x - Math.round(q.x / t) * t, dy = q.y - Math.round(q.y / (t * .9)) * t * .9; C.position.addScaledVector(new T.Vector3().setFromMatrixColumn(C.matrixWorld, 0), -dx).addScaledVector(new T.Vector3().setFromMatrixColumn(C.matrixWorld, 1), -dy); C.updateMatrixWorld();
    this.smT[0].instanceCount = this.tr[0].g.instanceCount; this.smT[1].instanceCount = Math.min(this.tr[1].g.instanceCount, this.tier ? 9000 : 2600);
    const r = this.r, a = r.getRenderTarget(); r.setRenderTarget(this.smRT); r.clear(true, true, false); r.render(this.smScene, C); r.setRenderTarget(a);
    U.uSMm.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(C.projectionMatrix).multiply(C.matrixWorldInverse); U.uSMk.value = 1;
  }
  // отражения настоящей долины: шесть граней вокруг точки, затем размытие под шероховатость
  probe(pos, L, S = 128) {
    this.pm2 ??= new T.PMREMGenerator(this.r); const rt = this.cube?.width === S ? this.cube : (this.cube?.dispose(), this.cube = new T.WebGLCubeRenderTarget(S, { type: T.HalfFloatType, generateMipmaps: false, minFilter: T.LinearFilter })), cc = this.cubeCam ??= new T.CubeCamera(3, 42000, rt); cc.renderTarget = rt; cc.position.copy(pos); const v = [this.tr[0].o, this.tr[1].o, this.fl].map(o => [o, o.visible]); v.forEach(q => q[0].visible = false); const r = this.r, a = r.getRenderTarget(), ac = r.autoClear, z = this.soft(L); r.autoClear = true; cc.update(r, this.scene); r.autoClear = ac; U.uZen.value.copy(z); v.forEach(q => q[0].visible = q[1]); const t = this.pm2.fromCubemap(rt.texture); r.setRenderTarget(a); return t;
  }
  soft() { const z = U.uZen.value.clone(); U.uZen.value.lerp(U.uHor.value, .42); return z; } // зенит в отражении светлее, иначе серебро выглядит синим
  // во время полёта: по одной грани за кадр, без заметной нагрузки
  probeStep(pos, L) {
    const S = 96; this.pm2 ??= new T.PMREMGenerator(this.r); if (!this.lv) { this.lv = { rt: new T.WebGLCubeRenderTarget(S, { type: T.HalfFloatType, generateMipmaps: false, minFilter: T.LinearFilter }), i: 0, out: null, key: '' }; this.lc = new T.CubeCamera(3, 42000, this.lv.rt); }
    const Q = this.lv, r = this.r, a = r.getRenderTarget(); if (!Q.out || Q.key !== L.key) { Q.key = L.key; Q.out?.dispose(); this.lc.position.copy(pos); const old = this.cube; this.cube = Q.rt; Q.out = this.probe(pos, L, S); this.cube = old; Q.i = 0; return Q.out.texture; }
    if (Q.i === 0) { this.lc.position.copy(pos); this.lc.updateMatrixWorld(); } if (this.lc.coordinateSystem !== r.coordinateSystem) { this.lc.coordinateSystem = r.coordinateSystem; this.lc.updateCoordinateSystem(); }
    if (Q.i < 6) { const v = [this.tr[0].o, this.tr[1].o, this.fl].map(o => [o, o.visible]); v.forEach(q => q[0].visible = false); const cam = this.lc.children[Q.i], z = this.soft(L); r.setRenderTarget(Q.rt, Q.i); r.clear(); r.render(this.scene, cam); U.uZen.value.copy(z); v.forEach(q => q[0].visible = q[1]); r.setRenderTarget(a); } else if (Q.i === 6) { this.pm2.fromCubemap(Q.rt.texture, Q.out); r.setRenderTarget(a); } Q.i = (Q.i + 1) % 12; return Q.out.texture;
  }
  cell(i, j) { const k = i * 4096 + j; let c = this.cells.get(k); if (c) return c; const R = rng(k * 7919 + 13), W = 128; c = []; for (let n = 0; n < 150; n++) { const x = (i + R()) * W, z = (j + R()) * W, q = R(), s = R(); if (Math.abs(x) > HALF - 50 || Math.abs(z) > HALF - 50 || q > this.forest(x, z) * .98) continue; if (this.near(x, z)) continue; c.push(x, this.h(x, z) - .5, z, 11 + s * s * 17); } if (this.cells.size > 1600) this.cells.clear(); this.cells.set(k, c); return c; }
  near(x, z) { const S = this.nearS, u = (x + 1000) / 5200 + .5, v = (z - 2100) / 5200 + .5; if (u < 0 || v < 0 || u >= 1 || v >= 1) return false; const a = ((v * S | 0) * S + (u * S | 0)) * 4; return this.nearD[a] > 60 || this.nearD[a + 1] > 40 || this.nearD[a + 2] > 40; }
  plant(cam) {
    if (Math.hypot(cam.x - this.treeAt[0], cam.z - this.treeAt[1]) < 90) return; this.treeAt = [cam.x, cam.z];
    const W = 128, R = this.tier ? 15 : 9, ci = Math.floor(cam.x / W), cj = Math.floor(cam.z / W), L = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(i, j); if (d <= R) L.push([d, ci + i, cj + j]); } L.sort((a, b) => a[0] - b[0]);
    const n = [0, 0], A = this.tr.map(t => t.g.attributes.at.array);
    for (const [d, i, j] of L) { const c = this.cell(i, j), q = d < 2.3 && n[0] * 4 + c.length < A[0].length * 1 ? 0 : 1; const st = d > R * .72 ? 8 : 4; for (let k = 0; k < c.length; k += st) { if (n[q] >= this.tr[q].n) break; A[q].set(c.slice(k, k + 4), n[q]++ * 4); } }
    this.tr.forEach((t, i) => { t.g.instanceCount = n[i]; t.g.attributes.at.needsUpdate = true; });
  }

  flakes() {
    const n = this.tier ? 5200 : 2000, P = new Float32Array(n * 3).map(() => Math.random()), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3));
    const m = mat(`uniform float uTime,uPx,uRain;uniform vec3 uVel;varying float a;void main(){vec3 B=vec3(70.,46.,70.);vec3 q=position*B+vec3(sin(uTime*.7+position.y*40.)*1.4,-uTime*mix(2.4,17.,uRain),cos(uTime*.6+position.x*40.)*1.4);q=mod(q-cameraPosition,B)-B*.5;vec4 v=viewMatrix*vec4(q+cameraPosition,1.);a=smoothstep(35.,18.,length(q))*smoothstep(1.,4.,-v.z);gl_Position=projectionMatrix*v;gl_PointSize=clamp(uPx*mix(.10,.05,uRain)/-v.z,1.,9.);}`, `uniform float uRain;varying float a;void main(){vec2 q=gl_PointCoord*2.-1.;if(uRain>.5)q.x*=5.;float r=dot(q,q);if(r>1.)discard;gl_FragColor=vec4((uAmb*2.6+uSunCol*.10+uTown*vec3(.12,.09,.06)+uHeadI*.25)*(1.-r),a*(1.-r)*uSnow*mix(.9,.45,uRain));}`, { uniforms: { uPx: this.px, uRain: this.rain = { value: 0 }, uVel: { value: new T.Vector3() } }, transparent: true, depthWrite: false });
    this.fl = new T.Points(g, m); this.fl.frustumCulled = false; this.fl.renderOrder = 30; this.fl.visible = false; this.scene.add(this.fl);
  }

  // ---------- освещение по часу и погоде ----------
  look(hour, wx = 'clear', o = {}) {
    const key = [Math.round(hour * 12), wx, o.mist ?? '', o.fog ?? '', o.cloud ?? ''].join(); if (this.looks.has(key)) { const L = this.looks.get(key); this.looks.delete(key); this.looks.set(key, L); return L; }
    const { el, dir } = sunAt(hour), W = WX[wx] || WX.clear; let i = 1; while (i < KEYS.length - 1 && KEYS[i][0] < el) i++;
    const A = KEYS[i - 1], B = KEYS[i], t = clamp((el - A[0]) / (B[0] - A[0])), cc = j => C(A[j]).lerp(C(B[j]), t), v3 = j => new T.Color(...A[j].map((a, k) => mix(a, B[j][k], t))), s = j => mix(A[j], B[j], t);
    const moon = el < -3.5, sun = moon ? new T.Vector3(-.45, .62, .64).normalize() : dir.clone(); if (!moon && sun.y < .012) { sun.y = .012; sun.normalize(); }
    const gray = W[1] > .9 ? .72 : W[1] > .8 ? .45 : 0, L = { key, el, hour, wx, sun, sunCol: v3(5).multiplyScalar(W[2]), zen: cc(1), hor: cc(2), glow: cc(3).multiplyScalar(1 - gray * .85), belt: cc(4).multiplyScalar(.55 * (1 - gray)), amb: v3(6), fog: s(7) * 1.15e-5 * (o.fog ?? 1) * W[0], exp: s(8) * (gray ? 1.12 : 1), stars: s(9) * (1 - gray), town: Math.max(s(10), wx === 'fog' || wx === 'snow' ? .35 : 0), cloud: o.cloud ?? W[1], disc: moon ? .06 : W[2] > .5 ? 1 : 0, mist: o.mist ?? 0, mistY: o.mistY ?? 1580, snow: W[3], rain: wx === 'rain' ? 1 : 0 };
    if (gray) { const g = L.hor.clone().lerp(L.zen, .35), l = g.r * .3 + g.g * .5 + g.b * .2, k = new T.Color(l * .95, l, l * 1.07); L.zen.lerp(k.clone().multiplyScalar(.82), gray); L.hor.lerp(k.clone().multiplyScalar(1.05), gray); L.amb.lerp(k.clone().multiplyScalar(.95), .5); }
    const sk = 's' + Math.round(el * 2) + (moon ? 'm' : ''); this.shades ??= new Map(); if (!this.shades.has(sk)) { this.shades.set(sk, this.bakeSun(sun)); if (this.shades.size > 8) { const f = this.shades.keys().next().value; this.shades.get(f).dispose(); this.shades.delete(f); } } L.shade = this.shades.get(sk);
    this.apply(L); L.env = this.envMap(); this.looks.set(key, L); if (this.looks.size > 10) { const k = this.looks.keys().next().value, q = this.looks.get(k); q.env.dispose(); this.looks.delete(k); }
    return L;
  }
  apply(L) {
    this.L = L; U.uSun.value.copy(L.sun); U.uSunCol.value.copy(L.sunCol); U.uZen.value.copy(L.zen); U.uHor.value.copy(L.hor); U.uGlow.value.copy(L.glow); U.uBelt.value.copy(L.belt); U.uAmb.value.copy(L.amb); U.uFogD.value = L.fog; U.uTown.value = L.town; U.uStars.value = L.stars; U.uCloud.value = L.cloud; U.uDisc.value = L.disc; U.uMist.value = L.mist; U.uMistY.value = L.mistY; U.uShade.value = L.shade; U.uSnow.value = L.snow; this.mist.visible = L.mist > 0; this.fl.visible = L.snow > 0; this.rain.value = L.rain;
  }
  envMap() { // отражения для кузова: небо, гребень гор, освещённый снег
    if (!this.pm) { this.pm = new T.PMREMGenerator(this.r); const s = this.es = new T.Scene(), m = mat(`varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, /* glsl */`varying vec3 d;void main(){vec3 v=normalize(d);float a=atan(v.x,v.z)/6.2832+.5;float r=.02+.17*texture2D(uNoise,vec2(a*2.,.37)).r+.05*texture2D(uNoise,vec2(a*9.,.7)).g;vec3 c=mix(sky(vec3(v.x,max(v.y,0.),v.z)),uHor*.85+uBelt*.25,.42);float k=texture2D(uNoise,vec2(v.x*.35+v.z*.2,v.z*.35)).r;c=mix(c,uHor*.6+uGlow*.35+uBelt*.4,smoothstep(.55,.8,k)*uCloud*step(0.,v.y)*.6);
 float az=dot(normalize(v.xz),normalize(uSun.xz));vec3 mt=(uAmb*1.0+uSunCol*.30*smoothstep(.1,-.8,az))*mix(vec3(.35,.33,.33),vec3(.9,.93,1.),smoothstep(.3,.7,texture2D(uNoise,vec2(a*14.,v.y*5.)).b));c=mix(c,mt,smoothstep(.012,-.012,v.y-r));
 vec3 g=vec3(.80,.86,.95)*(uAmb*1.05+uSunCol*max(uSun.y,.03)*.7);c=mix(c,g*(.55+.6*k),smoothstep(.0,-.10,v.y));c+=uSunCol*uDisc*smoothstep(.985,.998,dot(v,uSun))*5.;gl_FragColor=vec4(c,1.);}`, { side: T.BackSide }); s.add(new T.Mesh(new T.SphereGeometry(10, 48, 32), m)); }
    const t = this.pm.fromScene(this.es, 0, .1, 100); return t.texture;
  }

  update(cam, t, dt) {
    U.uTime.value = t; const p = cam.position; for (const c of this.chunks) { const [x, z] = c.userData.c, d = Math.max(Math.abs(p.x - x), Math.abs(p.z - z)), k = this.tier ? 1 : .6; c.geometry.index = this.lod[d < 2600 * k ? 0 : d < 5600 * k ? 1 : d < 10500 * k ? 2 : 3]; }
    this.plant(p); this.moveCabs(t); this.shadows(cam);
  }
}
