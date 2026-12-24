// AERION GT: загрузка сборки, материалы, двери, роторы, разборка на узлы, купола, экраны.
import * as T from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/meshopt_decoder.module.js';
import { inflate, U } from './world.js';
import { SHOTS, LINE, OPEN, fill } from './chute.js';

const mix = (a, b, t) => a + (b - a) * t, Q1 = new T.Quaternion(), AX = new T.Vector3(1, 0, 0), AZ = new T.Vector3(0, 0, 1), O1 = new T.Vector3(), V1 = new T.Vector3();
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const PAINT = [['Лунный титан', '#c5cad0', .94, .23], ['Графит', '#30343a', .90, .25], ['Полярный синий', '#12406f', .86, .24], ['Медь', '#b0623a', .92, .25], ['Белый лёд', '#eceff1', .12, .30]];
export const TRIM = [['Жемчуг', '#e6dfd3', '#b98a55'], ['Коньяк', '#8a4526', '#e0b48a'], ['Графит', '#2a2c31', '#8d949c']];
export const ACCENT = [['Ледяной синий', '#6fd6ff'], ['Аметист', '#9a7bff'], ['Шампань', '#ffc67a'], ['Изумруд', '#46e6a0']];

// узел: смещение в разобранном виде, задержка
const EX = {
  canopy: [0, 2.75, .9, 0], fairing: [0, 2.35, -1.35, .02], cage: [0, 1.95, 0, .10], doorL: [2.1, 1.35, 0, .04], doorR: [-2.1, 1.35, 0, .04], nose: [0, .95, 1.75, .10], hatchF: [0, 1.55, 2.0, .06], tail: [0, .95, -1.75, .10], hatchR: [0, 1.55, -2.0, .06],
  seat: [0, 1.30, 0, .16], dash: [0, 1.15, .35, .18], console: [0, .98, 0, .20], stick: [0, 1.12, 0, .18], lever: [0, 1.12, 0, .18], pedals: [0, .85, .55, .20], sill: [0, .42, 0, .26], tub: [0, .60, 0, .24], avionics: [0, 1.0, 1.0, .22], chuteF: [0, 1.25, 1.65, .14], chuteR: [0, 1.25, -1.65, .14],
  lights: [0, .06, 0, .30], lip: [0, -.16, 0, .30], frame: [0, .14, 0, .30], cables: [0, -.12, 0, .32], battery: [0, -.52, 0, .34], under: [0, -.98, 0, .30], splitter: [0, -1.24, 0, .26], leg: [0, -1.36, 0, .22], flapA: [0, -1.10, 0, .24], flapB: [0, -1.10, 0, .24],
};
export const NODES = [ // подпись, узел, локальная точка
  ['Каркас безопасности', 'cage', [0, 1.36, -.2]], ['Козырёк', 'canopy', [0, 1.0, 1.4]], ['Двери-крылья', 'doorL', [.85, .95, 0]], ['Обтекатель и заднее окно', 'fairing', [.2, 1.2, -1.7]], ['Носовая панель', 'nose', [.5, .78, 2.55]], ['Кормовая панель', 'tail', [-.55, .84, -2.5]],
  ['Четыре кресла', 'seat_FL', [0, .95, -.45]], ['Приборы', 'dash', [.36, .84, .93]], ['Два ротора на канал', 'rotorA_FL', [0, .05, 0]], ['Электромотор', 'motor_FR', [0, .45, 0]], ['Кольцевой канал', 'ductR_RL', [.5, .5, 0]],
  ['Парашют', 'chuteR', [0, .6, -2.5]], ['Нижняя рама', 'frame', [-1.6, .45, 1.95]], ['Углеродная ванна', 'tub', [-.75, .5, -.5]], ['Батарея, 14 модулей', 'battery', [.7, .18, .6]], ['Днище', 'under', [-1.5, .2, -1.9]], ['Сплиттер', 'splitter', [1.4, .11, 2.4]], ['Выдвижные ножки', 'leg_FL', [0, -.2, 0]],
];
const LEG = ['FL', 'FR', 'RL', 'RR'], FLAP = [['flapA', 1], ['flapB', -1]];

// ---------- мелкий рельеф материалов: считается от координат детали, без текстур ----------
export const DET = { uUnit: { value: 1 }, uHeat: { value: 0 } };
const DETAIL = /* glsl */`
uniform sampler2D uNoise;uniform float uHeat;varying vec3 oP;varying vec3 oN;
vec2 pl(){vec3 a=abs(oN);return a.y>a.x&&a.y>a.z?oP.xz:a.x>a.z?oP.zy:oP.xy;}
vec3 heat(float k){k=clamp(k,0.,1.);return k<.35?mix(vec3(.02,.10,.55),vec3(.0,.55,.75),k/.35):k<.65?mix(vec3(.0,.55,.75),vec3(.95,.75,.05),(k-.35)/.3):mix(vec3(.95,.75,.05),vec3(1.4,.08,.02),(k-.65)/.35);}
vec3 bump(vec3 n,float h){
#if KIND==0
 return n;
#else
 vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,n),r2=cross(n,sx);float d=dot(sx,r1);vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(d)*n-g);
#endif
}
float detail(inout vec3 c,inout float r){
#if KIND==1
 vec2 q=pl();float w=length(fwidth(q));float f=texture2D(uNoise,q*31.).r+texture2D(uNoise,q*67.+.3).g-1.;float k=smoothstep(.0016,.0002,w);r+=f*.05*k;c*=1.+f*.10*k;return 0.;
#elif KIND==2
 vec2 q=pl()/.0042;float w=length(fwidth(q));vec2 i=floor(q),f=fract(q)-.5;float t=step(2.,mod(i.x-i.y,4.)),k=smoothstep(1.1,.25,w);float a=t>.5?f.x:f.y,b=t>.5?f.y:f.x;c*=mix(1.,(t>.5?1.55:.62)*(1.-.35*abs(a)*2.),k);r+=k*(t>.5?-.06:.05);return .00016*k*(1.-4.*a*a);
#elif KIND==3
 vec2 q=pl();float w=length(fwidth(q));float k=smoothstep(.0022,.0004,w);float n=texture2D(uNoise,q*9.).a,m=texture2D(uNoise,q*23.+.17).b;float h=smoothstep(.30,.62,n*.55+m*.45);c*=1.-.10*k*(1.-h);r+=.07*k*(1.-h);return .00022*h*k;
#elif KIND==4
 vec2 q=pl();float n=texture2D(uNoise,q*14.).r+texture2D(uNoise,q*41.).b-1.;c*=1.+.45*n;return 0.;
#elif KIND==5
 vec2 q=pl();float w=length(fwidth(q));float n=texture2D(uNoise,q*12.).a+texture2D(uNoise,q*vec2(37.,9.)).r-1.;r+=n*.035;c*=1.+n*.03;return .000012*n*smoothstep(.0012,.0003,w);
#elif KIND==6
 vec2 q=pl();float n=texture2D(uNoise,q*vec2(2.,60.)).r-.5;r+=n*.14;c*=1.+n*.10;return 0.;
#elif KIND==7
 vec2 q=pl()/.0016;float k=smoothstep(1.2,.3,length(fwidth(q)));vec2 f=fract(q);c*=1.-.35*k*(step(.5,f.x)==step(.5,f.y)?1.:0.);return 0.;
#else
 return 0.;
#endif
}
`;

export class GT {
  constructor() { this.group = new T.Group(); this.n = {}; this.home = {}; this.spin = [0, 0, 0, 0]; this.s = {}; this.scene = new T.Scene(); this.scene.add(this.group); }
  async load(get, lite) {
    const b = await inflate((await get(lite ? 'data/gt-lite.json' : 'data/gt.json')).z); await MeshoptDecoder.ready;
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer, ''), root = g.scene.children[0];
    this.mats = this.materials(); this.root = root; this.group.add(root);
    for (const n of root.children) { this.n[n.name] = n; this.home[n.name] = n.position.clone(); n.traverse(o => { if (o.isMesh) { o.material = this.mats[o.material.name] || this.mats.Dark; const lit = !!o.material.isMeshStandardMaterial; o.receiveShadow = lit; o.castShadow = lit && o.material !== this.mats.Glass; if (o.material === this.mats.Glass) o.renderOrder = 50; } }); }
    this.mans = Object.values(this.n).filter(n => n.name.startsWith('manikin')); this.mans.forEach(m => m.visible = false);
    this.hidden = ['battery', 'cables', 'frame', 'avionics', 'chuteF', 'chuteR'].map(k => this.n[k]); this.q0 = {}; for (const k of LEG) for (const p of ['leg_', 'flapA_', 'flapB_']) this.q0[p + k] = this.n[p + k].quaternion.clone();
    this.unit = 1; root.updateMatrixWorld(true); this.n.nose.traverse(o => { if (o.isMesh) this.unit = new T.Vector3().setFromMatrixScale(o.matrixWorld).x; }); DET.uUnit.value = this.unit;
    const K = this.key = new T.DirectionalLight(0xffffff, 1); K.castShadow = true; K.shadow.mapSize.setScalar(lite ? 1024 : 2048); Object.assign(K.shadow.camera, { left: -3.7, right: 3.7, top: 3.7, bottom: -3.7, near: 4, far: 40 }); K.shadow.bias = -.0006; K.shadow.normalBias = .012; K.shadow.radius = 2.2; this.scene.add(K, K.target); this.extra(); this.finish(0, 0, 0); this.screens();
  }
  materials() {
    // запечённое затенение, мелкий рельеф материала и карта нагрузок каркаса
    const ao = (m, kind = 0) => { m.vertexColors = true; m.defines = { ...m.defines, KIND: kind }; m.onBeforeCompile = s => {
      Object.assign(s.uniforms, DET, { uNoise: U.uNoise }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uUnit;varying vec3 oP;varying vec3 oN;').replace('#include <begin_vertex>', '#include <begin_vertex>\noP=position*uUnit;oN=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + DETAIL).replace('#include <color_fragment>', 'vec3 dT;float dR=0.,dH=detail(diffuseColor.rgb,dR);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness+dR,.03,1.);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=bump(normal,dH);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if KIND==5\nif(uHeat>0.&&vColor.a<.995){vec3 q=heat(vColor.a);totalEmissiveRadiance+=q*uHeat*.8;diffuseColor.rgb=mix(diffuseColor.rgb,q*.25,uHeat);}\n#endif')
        .replace('#include <aomap_fragment>', 'float A=vColor.r;reflectedLight.indirectDiffuse*=A;reflectedLight.indirectSpecular*=mix(A,1.,.18);reflectedLight.directDiffuse*=mix(A,1.,.45);reflectedLight.directSpecular*=smoothstep(.12,.62,A);\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=mix(A,1.,.3);\n#endif'); }; m.customProgramCacheKey = () => 'gt' + kind; return m; };
    const S = (c, m, r, o = {}, k = 0) => ao(new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r, ...o }), k), E = (c, i) => { const m = new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) }); m.userData = { c: new T.Color(c), i }; return m; };
    const glass = new T.MeshPhysicalMaterial({ color: '#0a1016', metalness: 0, roughness: .025, ior: 1.55, transparent: true, opacity: .40, side: T.DoubleSide, depthWrite: false, envMapIntensity: 1.25 });
    glass.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float fz=pow(1.-abs(dot(normalize(vViewPosition),normal)),4.);diffuseColor.a=clamp(diffuseColor.a+dot(totalSpecular,vec3(.34))+fz*.18,0.,1.);\n#include <opaque_fragment>'); };
    return {
      Paint: ao(new T.MeshPhysicalMaterial({ color: '#c5cad0', metalness: .94, roughness: .24, clearcoat: 1, clearcoatRoughness: .035 }), 1), Inner: S('#23262a', .4, .62), Dark: S('#101215', .35, .40), Carbon: S('#1a1c20', .45, .30, {}, 2), Gloss: S('#07080a', .3, .12), Chrome: S('#e6e8ea', 1, .08), Metal: S('#9aa0a7', 1, .32, {}, 6), Blade: S('#b9bec4', 1, .24), Glass: glass, Cage: S('#a89f95', 1, .26, {}, 5),
      LampFront: E('#f3f8ff', 5), LampHead: E('#eef6ff', 5), LampRear: E('#ff140c', 4), LampTurn: E('#ff7a10', 0), LampTail: E('#ffffff', 2), Port: E('#ff1e14', 1.6), Starboard: E('#12d862', 1.6), Ring: E('#6fd6ff', 2.4), Glow: E('#6fd6ff', 1.1), Signal: S('#ff631f', 0, .42, { emissive: '#ff4a0a', emissiveIntensity: .35 }),
      Leather: S('#e6dfd3', 0, .50, {}, 3), Quilt: S('#e6dfd3', 0, .47, {}, 3), Suede: S('#17191c', 0, .95, {}, 4), Thread: S('#b98a55', 0, .6), Cord: S('#1a1310', 0, .5, { emissive: '#ff4a10', emissiveIntensity: 0 }), Belt: S('#15181c', 0, .7, {}, 7), Cell: S('#27333f', .55, .36), Fabric: S('#e9e4da', 0, .8, {}, 7), Manikin: S('#b7c3cf', 0, .5),
      Screen: new T.MeshBasicMaterial(), Screen2: new T.MeshBasicMaterial(), Screen3: new T.MeshBasicMaterial(),
    };
  }
  finish(p, t, a) {
    const M = this.mats, P = PAINT[p]; M.Paint.color.set(P[1]); M.Paint.metalness = P[2]; M.Paint.roughness = P[3]; M.Leather.color.set(TRIM[t][1]); M.Quilt.color.set(TRIM[t][1]); M.Thread.color.set(TRIM[t][2]); this.accent = new T.Color(ACCENT[a][1]); this.fin = [p, t, a];
  }
  extra() {
    // размытый диск на оборотах
    const m = this.discM = new T.ShaderMaterial({ uniforms: { k: { value: 0 }, c: { value: new T.Color(.5, .55, .6) }, t: { value: 0 } }, vertexShader: 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 q;uniform float k,t;uniform vec3 c;void main(){float r=length(q)/.51,a=atan(q.y,q.x);float s=.55+.45*sin(a*9.+t*3.+r*5.)*sin(a*4.-t*2.);gl_FragColor=vec4(c*(.45+.9*s*r),k*smoothstep(1.,.97,r)*smoothstep(.2,.32,r)*(.30+.34*s));}', transparent: true, depthWrite: false, side: T.DoubleSide });
    for (const k of ['FL', 'FR', 'RL', 'RR']) { const d = new T.Mesh(new T.RingGeometry(.1, .51, 48).rotateX(-Math.PI / 2), m); d.position.y = .012; d.renderOrder = 40; this.n['rotorA_' + k].add(d); }
    // купола: 28 клиньев, вздутые между строп, просвечивают на солнце
    const G = 28, R = 14, SUB = 4, W0 = G * SUB + 1, mk = () => { const P = [], C = [], I = [], o = new T.Color('#ff5a1c'), w = new T.Color('#f4f2ee'), b = new T.Color('#1b6d9c'); for (let j = 0; j <= R; j++) for (let i = 0; i < W0; i++) { const a = i / (W0 - 1) * 6.2832, v = .035 + j / R * .965, f = v * 1.66, e = Math.abs((i % SUB) / SUB * 2 - 1), u = 1 - .085 * e * e * Math.sin(Math.min(f, 1.5)), r = Math.sin(f) * u; P.push(Math.cos(a) * r, Math.cos(f) * .70 * (1 + (1 - u) * -.6), Math.sin(a) * r); const gore = Math.floor(i / SUB) % 2, c = v > .70 && v < .80 ? b : gore ? w : o; C.push(c.r, c.g, c.b); } for (let j = 0; j < R; j++) for (let i = 0; i < W0 - 1; i++) { const p = j * W0 + i; I.push(p, p + 1, p + W0, p + 1, p + W0 + 1, p + W0); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
    const cg = mk(), cm = new T.MeshStandardMaterial({ vertexColors: true, roughness: .78, side: T.DoubleSide }); cm.onBeforeCompile = s => { s.uniforms.uSun = U.uSun; s.uniforms.uSunCol = U.uSunCol; s.uniforms.uNoise = U.uNoise; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 oP;').replace('#include <begin_vertex>', '#include <begin_vertex>\noP=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 oP;uniform vec3 uSun,uSunCol;uniform sampler2D uNoise;').replace('#include <opaque_fragment>', 'vec3 wn=inverseTransformDirection(normal,viewMatrix);float bk=max(-dot(wn,uSun),0.),rib=abs(fract(atan(oP.z,oP.x)/6.28318*28.)-.5);outgoingLight+=diffuseColor.rgb*uSunCol*bk*.16;outgoingLight*=1.-.35*smoothstep(.46,.5,rib);outgoingLight*=.88+.24*texture2D(uNoise,vec2(atan(oP.z,oP.x)*2.,oP.y*1.5)).r;\n#include <opaque_fragment>'); };
    const lm = new T.LineBasicMaterial({ color: '#dfe6ec', transparent: true, opacity: .62 });
    this.chutes = [1, -1].map(s => { const q = new T.Group(), c = new T.Mesh(cg, cm), l = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(new Float32Array((G + 4) * 6), 3)), lm); c.castShadow = true; q.add(c, l); this.group.add(q); q.visible = false; l.frustumCulled = false; return { q, c, l, s }; }); this.G = G;
    // вспышка и дым пиропатронов: облако остаётся в воздухе, пока машина падает
    const n = 46, Pq = new Float32Array(n * 3), Sd = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) Sd[i * 4 + k] = Math.random(); const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(Pq, 3)); pg.setAttribute('sd', new T.BufferAttribute(Sd, 4));
    this.puffs = [1, -1].map(s => { const m = new T.ShaderMaterial({ uniforms: { s: { value: -1 }, off: { value: new T.Vector3() }, px: { value: 700 }, uNoise: U.uNoise, uSunCol: U.uSunCol, uAmb: U.uAmb }, vertexShader: 'attribute vec4 sd;uniform float s,px;uniform vec3 off;varying float a,k,h;void main(){float t=max(s,0.),e=1.-exp(-t*(3.+sd.w*2.));float an=sd.x*6.283,sp=.10+.55*sd.y;vec3 d=normalize(vec3(cos(an)*sp,1.,sin(an)*sp));vec3 p=d*e*(1.2+3.6*sd.z)+vec3(cos(an),.4,sin(an))*t*.35*sd.y+off;vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;float z=(.28+1.25*e+t*.55)*(.6+.8*sd.w);gl_PointSize=min(px*z/-v.z,420.);a=smoothstep(0.,.03,t)*exp(-t*1.25)*(.25+.35*sd.z);k=sd.x*7.;h=exp(-t*14.);}', fragmentShader: 'varying float a,k,h;uniform sampler2D uNoise;uniform vec3 uSunCol,uAmb;void main(){vec2 q=gl_PointCoord-.5;float r=length(q)*2.,n=texture2D(uNoise,q*.42+k).r,m=smoothstep(1.,.15,r+ (n-.5)*.9);vec3 c=vec3(.62)*(uAmb*1.6+uSunCol*.10*(1.2-q.y))+vec3(9.,3.6,.9)*h;gl_FragColor=vec4(c,m*a+m*h*.6);}', transparent: true, depthWrite: false }); const p = new T.Points(pg, m); p.frustumCulled = false; p.visible = false; p.renderOrder = 60; this.group.add(p); const f = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 q;void main(){q=uv-.5;vec4 v=modelViewMatrix*vec4(0.,0.,0.,1.);v.xy+=q*vec2(3.4,4.6);gl_Position=projectionMatrix*v;}', fragmentShader: 'varying vec2 q;uniform float k;void main(){float r=length(q*vec2(1.5,1.))*2.;float a=max(0.,1.-r);gl_FragColor=vec4(vec3(16.,8.5,3.4)*k*a*a,k*a);}', transparent: true, depthWrite: false, blending: T.AdditiveBlending })); f.position.set(0, 1.3, s * 2.35); f.visible = false; f.frustumCulled = false; f.renderOrder = 61; this.group.add(f); return { p, m, f, s }; });
    // проекция на козырёк перед пилотом
    const hc = document.createElement('canvas'); hc.width = 512; hc.height = 256; this.hg = hc.getContext('2d'); this.ht = new T.CanvasTexture(hc); this.ht.colorSpace = T.SRGBColorSpace; this.hud = new T.Mesh(new T.PlaneGeometry(.50, .25), new T.MeshBasicMaterial({ map: this.ht, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, color: new T.Color(1.5, 1.5, 1.5) })); this.hud.position.set(.365, 1.085, 1.16); this.hud.rotation.set(.08, Math.PI, 0); this.hud.visible = false; this.hud.renderOrder = 55; this.root.add(this.hud);
    // пятно тени под машиной
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), im = x.createImageData(128, 128); const sd = (X, Z) => { let d = 9; for (const [a, b] of [[1.07, 1.97], [-1.07, 1.97], [1.07, -2], [-1.07, -2]]) d = Math.min(d, Math.hypot(X - a, Z - b) - .72); const bx = Math.max(Math.abs(X) - .9, 0), bz = Math.max(Math.abs(Z) - 2.6, 0); return Math.min(d, Math.hypot(bx, bz)); };
    const sil = new Uint8Array(128 * 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const d = sd((i / 127 - .5) * 6.4, (j / 127 - .5) * 8.4); im.data[(j * 128 + i) * 4 + 3] = 255 * ss(.95, -.35, d); sil[j * 128 + i] = 255 * ss(.04, -.04, d + .02) * (Math.min(...[[1.07, 1.97], [-1.07, 1.97], [1.07, -2], [-1.07, -2]].map(([a, b]) => Math.hypot((i / 127 - .5) * 6.4 - a, (j / 127 - .5) * 8.4 - b))) < .42 ? .55 : 1); } x.putImageData(im, 0, 0); const st = new T.DataTexture(sil, 128, 128, T.RedFormat); st.generateMipmaps = true; st.minFilter = T.LinearMipmapLinearFilter; st.magFilter = T.LinearFilter; st.needsUpdate = true; U.uSil.value = st;
    this.blob = new T.Mesh(new T.PlaneGeometry(6.4, 8.4).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false, color: 0 })); this.blob.renderOrder = 1; this.scene.add(this.blob);
  }
  screens() {
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new T.CanvasTexture(c); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return [c.getContext('2d'), t]; };
    [this.s1, this.t1] = mk(1024, 360);[this.s2, this.t2] = mk(512, 360);[this.s3, this.t3] = mk(256, 256); this.mats.Screen.map = this.t1; this.mats.Screen2.map = this.t2; this.mats.Screen3.map = this.t3; for (const m of ['Screen', 'Screen2', 'Screen3']) this.mats[m].color.setScalar(1.25); this.paintScreens({ spd: 0, alt: 0, hdg: 84, bank: 0, pitch: 0 });
  }
  paintScreens(f) {
    const g = this.s1, A = '#' + this.accent.getHexString(), F = (n, w = 400) => `${w} ${n}px Inter,Arial`, en = this.en, mt = '#8fa3b5', dk = '#1c2a36', arc = (c, x, y, r, a, b, w, s) => { c.lineWidth = w; c.strokeStyle = s; c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); }; g.fillStyle = '#05090e'; g.fillRect(0, 0, 1024, 360); g.textBaseline = 'alphabetic';
    // авиагоризонт на всю высоту, по краям скорость и высота, как видит глаз при взгляде вперёд
    g.save(); g.beginPath(); g.roundRect(292, 22, 440, 316, 26); g.clip(); g.translate(512, 180); g.rotate(-f.bank); g.translate(0, f.pitch * 420); let q = g.createLinearGradient(0, -260, 0, 0); q.addColorStop(0, '#0d3d74'); q.addColorStop(1, '#3f8fcb'); g.fillStyle = q; g.fillRect(-600, -600, 1200, 600); g.fillStyle = '#4a3325'; g.fillRect(-600, 0, 1200, 600); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-600, 0); g.lineTo(600, 0); for (let i = -5; i <= 5; i++) if (i) { g.moveTo(-(i % 2 ? 28 : 56), i * 32); g.lineTo(i % 2 ? 28 : 56, i * 32); } g.stroke(); g.restore();
    g.strokeStyle = '#ff631f'; g.lineWidth = 7; g.beginPath(); g.moveTo(420, 180); g.lineTo(474, 180); g.lineTo(490, 196); g.moveTo(604, 180); g.lineTo(550, 180); g.lineTo(534, 196); g.stroke(); g.fillStyle = '#05090ecc'; g.beginPath(); g.roundRect(462, 30, 100, 40, 10); g.fill(); g.textAlign = 'center'; g.fillStyle = A; g.font = F(28, 500); g.fillText(String(Math.round(f.hdg + 360) % 360).padStart(3, '0') + '°', 512, 60);
    arc(g, 146, 172, 118, 2.4, 7.02, 11, dk); arc(g, 146, 172, 118, 2.4, 2.4 + 4.62 * clamp(f.spd / 320, .004, 1), 11, A); g.fillStyle = '#fff'; g.font = F(84, 500); g.fillText(Math.round(f.spd), 146, 192); g.font = F(26); g.fillStyle = mt; g.fillText(en ? 'km/h' : 'км/ч', 146, 236);
    g.fillStyle = '#fff'; g.font = F(76, 500); g.fillText(Math.round(f.alt), 880, 104); g.fillStyle = mt; g.font = F(24); g.fillText(en ? 'm above ground' : 'м над склоном', 880, 138); for (let i = 0; i < 4; i++) { const x = 838 + (i % 2) * 84, y = 200 + (i >> 1) * 86; arc(g, x, y, 32, 0, 7, 8, dk); arc(g, x, y, 32, -1.57, -1.57 + 6.28 * clamp((f.thr ?? .5) + Math.sin(i * 2) * .02), 8, A); g.fillStyle = '#fff'; g.font = F(21); g.fillText(Math.round(100 * (f.thr ?? .5)), x, y + 8); } if (f.warn) { g.fillStyle = '#ff2a1e'; g.beginPath(); g.roundRect(330, 262, 364, 58, 14); g.fill(); g.fillStyle = '#fff'; g.font = F(30, 500); g.fillText(en ? 'MOTORS OFF' : 'МОТОРЫ ОТКЛЮЧЕНЫ', 512, 302); } this.t1.needsUpdate = true;
    const h = this.s2; h.fillStyle = '#05090e'; h.fillRect(0, 0, 512, 360); h.strokeStyle = '#1b3444'; h.lineWidth = 2; for (let i = 0; i < 9; i++) { h.beginPath(); for (let x = 0; x <= 512; x += 10) h.lineTo(x, 14 + i * 26 + Math.sin(x * .02 + i * 1.3) * 14 + Math.sin(x * .05 + i) * 5); h.stroke(); } h.strokeStyle = A; h.lineWidth = 6; h.beginPath(); h.moveTo(40, 220); h.bezierCurveTo(190, 200, 210, 90, 470, 50); h.stroke(); h.fillStyle = '#ff631f'; h.beginPath(); h.arc(212, 142, 12, 0, 7); h.fill(); h.fillStyle = '#0b131b'; h.fillRect(0, 254, 512, 106); h.textAlign = 'left'; h.fillStyle = '#fff'; h.font = F(46, 500); h.fillText(Math.round(f.bat ?? 82) + ' %', 26, 324); h.fillStyle = mt; h.font = F(22); h.fillText(en ? 'Battery' : 'Батарея', 160, 300); h.fillStyle = dk; h.fillRect(160, 314, 320, 13); h.fillStyle = A; h.fillRect(160, 314, 3.2 * (f.bat ?? 82), 13); this.t2.needsUpdate = true;
    const k = this.s3; k.fillStyle = '#05090e'; k.fillRect(0, 0, 256, 256); for (const [x, v] of [[70, 21], [186, 22]]) { k.strokeStyle = '#1c2a36'; k.lineWidth = 9; k.beginPath(); k.arc(x, 120, 46, 2.4, 7); k.stroke(); k.strokeStyle = A; k.beginPath(); k.arc(x, 120, 46, 2.4, 5.2); k.stroke(); k.fillStyle = '#fff'; k.font = F(30); k.textAlign = 'center'; k.fillText(v + '°', x, 131); } k.font = F(17); k.fillStyle = '#8fa3b5'; k.fillText(en ? 'Climate' : 'Климат', 128, 214); this.t3.needsUpdate = true;
  }

  // состояние кадра: doors, ex, gear, sq, thr, lights, brake, turn, man, res, inside, up, sx, sy, show, heat
  pose(o, dt = 0, t = 0) {
    const n = this.n, H = this.home, M = this.mats, e = o.ex || 0, put = (k, x, y, z) => n[k].position.set(H[k].x + x, H[k].y + y, H[k].z + z);
    const lift = 1.38 * ss(0, .5, e), gear = o.gear ?? 1, g1 = ss(0, 1, gear), sq = (o.sq || 0) * .16; this.lift = lift; this.root.position.y = .10 * g1 * (1 - ss(0, .3, e)) - sq;
    for (const k in EX) { const [x, y, z, d] = EX[k], u = ss(d, d + .62, e); if (n[k]) put(k, x * u, y * u + lift, z * u); else for (const q of LEG) if (n[k + '_' + q]) put(k + '_' + q, x * u, y * u + lift, z * u); }
    [['FL', 1, 1], ['FR', -1, 1], ['RL', 1, -1], ['RR', -1, -1]].forEach(([q, sx, sz], i) => {
      const u = ss(.14, .74, e), v = ss(.34, .96, e), r = (o.rot?.[i] ?? 1) * (o.thr ?? 0); this.spin[i] += dt * r * (17 + i * .13) * (i % 3 ? -1 : 1); const X = sx * .95 * u, Z = sz * .80 * u, D = (sz > 0 ? 'ductF_' : 'ductR_') + q;
      put(D, X, lift + .02 * u, Z); put('motor_' + q, X, lift + .30 * v, Z); put('rotorB_' + q, X, lift - .34 * v, Z); put('rotorA_' + q, X, lift + .86 * v, Z); n['rotorA_' + q].rotation.y = this.spin[i]; n['rotorB_' + q].rotation.y = -this.spin[i] * .8;
      // ножка: сначала открываются створки, потом рессора выходит вниз и пружинит при касании
      const L = n['leg_' + q], fl = Math.max(ss(0, .38, gear), ss(0, .2, e)), sw = Math.max(ss(.30, 1, gear), ss(0, .3, e)); L.quaternion.copy(this.q0['leg_' + q]).multiply(Q1.setFromAxisAngle(AX, -(1.48 * (1 - sw) + sq * 2.6) * sz)); L.visible = sw > .002 || fl > .01;
      for (const [f, s] of FLAP) { const F = n[f + '_' + q], q0 = this.q0[f + '_' + q]; F.quaternion.copy(q0); O1.set(s * .0455 * sx, -.0655, 0).applyQuaternion(q0); F.position.add(O1); F.quaternion.multiply(Q1.setFromAxisAngle(AZ, s * 1.75 * fl * sx)); }
    });
    // дверь: сначала штыри выходят из дуг, потом подъём вокруг оси петель; боковое стекло можно сбросить
    const d = o.doors || 0, pin = ss(0, .14, d), a = 1.326 * ss(.10, 1, d), ej = o.eject || 0; n.doorL.rotation.z = a; n.doorR.rotation.z = -a;
    for (const s of [1, -1]) { const k = s > 0 ? 'L' : 'R', D = n['door' + k]; for (const q of ['pane_', 'pinA_', 'pinB_']) { const m = n[q + k]; m.position.copy(D.position); m.rotation.set(0, 0, D.rotation.z); if (q !== 'pane_') m.position.z += (q === 'pinA_' ? -1 : 1) * .040 * Math.max(pin, ss(0, .06, ej)); } if (ej > 0 && o.flip) this.drop(n['pane_' + k], s, ej, o.flip); }
    this.hidden.forEach(h => h.visible = e > .001 || !!d); n.stick.rotation.set(-(o.sy || 0) * .25, 0, -(o.sx || 0) * .28); n.lever.rotation.set(-(o.up || 0) * .20, 0, 0); n.pedals.position.z += 0;
    this.discM.uniforms.k.value = ss(.35, .9, o.thr ?? 0) * (1 - e); this.discM.uniforms.t.value = t;
    this.mans.forEach(m => { m.visible = !!o.man; const k = (o.man || 180) / 180; m.scale.setScalar(k); m.position.y = H[m.name].y + .10 * (1 - k) + lift + EX.seat[1] * ss(EX.seat[3], EX.seat[3] + .62, e); m.position.z = H[m.name].z - .06 * (1 - k); });
    M.Cord.emissiveIntensity = o.flip ? 1.1 : 0;
    // показ одного каркаса
    const only = o.show === 'cage'; if (only || this.wasOnly) { this.wasOnly = only; for (const k in n) { if (/^(manikin|battery|cables|avionics|chute)/.test(k)) continue; n[k].visible = !only || /^(cage|frame|tub|seat|sill|leg)/.test(k); } if (only) n.frame.visible = true; } DET.uHeat.value = o.heat || 0;
    // огни
    const L = o.lights ?? 1, em = (k, i) => M[k].color.copy(M[k].userData.c).multiplyScalar(i), pulse = o.hover ? .72 + .38 * Math.sin(t * 2.2) : 1, bl = (t % 1.5) < .09 || ((t % 1.5) > .18 && (t % 1.5) < .25);
    em('LampFront', L ? 4 + L * 2.2 : .25); em('LampHead', L > 1 ? 13 : L ? 2 : .3); em('LampRear', (L ? 2.6 : .25) + (o.brake || 0) * 7); em('LampTail', L ? 1.4 + (bl ? 14 : 0) : .1); em('Port', L ? 1.5 : .2); em('Starboard', L ? 1.4 : .2); const tn = o.turn && (t % .8) < .45; em('LampTurn', tn ? 6 : .5);
    M.Ring.userData.c = M.Glow.userData.c = this.accent; em('Ring', (L ? 2.3 : .5) * pulse); em('Glow', (o.inside ? .62 : 1.25) * (L ? 1 : .6)); M.Glass.opacity = o.inside ? .06 : .40; this.hud.visible = !!(o.inside && o.fly);
    this.rescue(o.res, t);
  }
  // сброс бокового стекла у перевёрнутой машины: толчок наружу, затем падение плашмя. f: нормаль и расстояние до земли
  drop(m, s, e, f) {
    if (!this.pc) { const b = new T.Box3(); this.n.pane_L.children[0].traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox); } }); this.pc = b.getCenter(new T.Vector3()).multiplyScalar(this.unit); }
    const N = V1.set(...f.n), c0 = this.pc.clone(); c0.x *= s; const p0 = m.position.clone(), a = c0.clone().add(p0), z = a.z, b = new T.Vector3(s * 1.98, (f.d - .10 - N.z * z) / N.y, z), q = new T.Quaternion().setFromUnitVectors(O1.set(.90 * s, .43, 0).normalize(), N), u = ss(0, .30, e) * .22 + e * .78, w = Math.max(0, (e - .10) / .90) ** 2;
    m.quaternion.slerp(q, ss(.12, 1, e)); a.x += (b.x - a.x) * u; a.y += (b.y - a.y) * w; m.position.copy(a.sub(c0.applyQuaternion(m.quaternion)));
  }
  // купола и пиропатроны. r: {t: секунды после команды, drop: сколько уже пролетели, fwd: скорость вперёд, land: секунды после касания}
  rescue(r, t) {
    const n = this.n, G = this.G; [0, 1].forEach(i => {
      const q = this.chutes[i], f = this.puffs[i], s = r ? r.t - SHOTS[i] : -1, hatch = n[i ? 'hatchR' : 'hatchF']; q.q.visible = s > .02; f.p.visible = s > 0 && s < 3.2; f.f.visible = s > 0 && s < .13; if (!r) { hatch.visible = !this.wasOnly; if (hatch.rotation.x) hatch.rotation.x = 0; return; }
      if (f.f.visible) { f.m.uniforms.s.value = s; f.f.material.uniforms.k.value = 1 - s / .13; f.f.position.y = 1.3 + s * 6; }
      if (f.p.visible) { const u = f.m.uniforms; u.s.value = s; if (f.d0 === undefined || s < f.ls) { f.d0 = r.drop; f.z0 = 0; } f.z0 += (r.fwd || 0) * Math.max(0, s - (f.ls ?? 0)) * (s > (f.ls ?? 9) ? 1 : 0); u.off.value.set(0, .8 + (r.drop - f.d0), q.s * 2.3 - f.z0); } f.ls = s > 0 ? s : 9;
      hatch.visible = s < 2.2; if (s > 0 && s < 2.2) { hatch.position.y += 11 * s - 1.4 * s * s; hatch.position.x += (i ? 1 : -1) * s * 2.4; hatch.position.z += q.s * s * 1.2 - (r.fwd || 0) * .4 * s; hatch.rotation.x = s * 9 * q.s; const a = hatch.rotation.x, hz = q.s * 2.3, hy = .8; hatch.position.y += hy - (hy * Math.cos(a) - hz * Math.sin(a)); hatch.position.z += hz - (hy * Math.sin(a) + hz * Math.cos(a)); } else hatch.rotation.x = 0; if (!q.q.visible) return;
      const F = fill(s), up = ss(0, LINE, s), br = 1 + .10 * Math.exp(-2.2 * Math.max(0, s - OPEN - .3)) * Math.sin(8 * (s - OPEN)) * ss(OPEN - .2, OPEN + .2, s), c = r.land ? ss(0, 3.4, r.land) : 0, rad = mix(.20, 6.4, F) * br * (1 - c * .12), H = mix(.9, 17.5, up) * (1 - .985 * c * c), lean = q.s * .37 * F * (1 - c), w = Math.sin(t * .9 + q.s) * .05 * F, len = mix(2.6, rad * .95, F) * (1 - .9 * c);
      const cx = Math.sin(w) * H + c * 9, cz = q.s * (2.3 + Math.sin(Math.abs(lean)) * H + c * 4), cy = .8 + Math.cos(lean) * H; q.c.position.set(cx, cy, cz); q.c.scale.set(rad, len, rad); q.c.rotation.set(lean + (1 - F) * Math.sin(t * 19) * .10 * up, F * .2 * Math.sin(t * .3), -w + c * .7);
      const P = q.l.geometry.attributes.position.array, k = .20, jx = cx * k, jy = .8 + (cy - .8) * k, jz = q.s * 2.3 + (cz - q.s * 2.3) * k, m = q.c; m.updateMatrix(); for (let i = 0; i < G; i++) { const a = i / G * 6.2832, b = i * 6; V1.set(Math.cos(a) * .985, -.06, Math.sin(a) * .985).applyMatrix4(m.matrix); P[b] = jx; P[b + 1] = jy; P[b + 2] = jz; P[b + 3] = V1.x; P[b + 4] = V1.y; P[b + 5] = V1.z; }
      for (let i = 0; i < 4; i++) { const b = (G + i) * 6; P[b] = (i % 2 ? 1 : -1) * .30; P[b + 1] = .78 + this.root.position.y; P[b + 2] = q.s * (i < 2 ? 2.42 : 2.02); P[b + 3] = jx; P[b + 4] = jy; P[b + 5] = jz; } q.l.geometry.attributes.position.needsUpdate = true;
    });
  }
  // проекция: скорость, высота, вектор полёта
  paintHud(f) { const g = this.hg, c = '#7dffb8'; g.clearRect(0, 0, 512, 256); g.strokeStyle = g.fillStyle = c; g.lineWidth = 2.5; g.font = '500 40px Inter,Arial'; g.textAlign = 'left'; g.fillText(Math.round(f.spd), 30, 140); g.textAlign = 'right'; g.fillText(Math.round(f.alt), 484, 140); g.font = '400 17px Inter,Arial'; g.fillText(this.en ? 'm' : 'м', 484, 164); g.textAlign = 'left'; g.fillText(this.en ? 'km/h' : 'км/ч', 30, 164); g.textAlign = 'center'; g.font = '500 22px Inter,Arial'; g.fillText(String(Math.round(f.hdg + 360) % 360).padStart(3, '0'), 256, 34); g.beginPath(); for (let i = -4; i <= 4; i++) { const x = 256 + i * 22 - (f.hdg % 5) * 4.4; g.moveTo(x, 44); g.lineTo(x, i % 2 ? 50 : 55); } g.stroke(); g.save(); g.translate(256, 132); g.rotate(-f.bank); g.beginPath(); g.moveTo(-112, 0); g.lineTo(-40, 0); g.moveTo(40, 0); g.lineTo(112, 0); g.stroke(); g.restore(); const y = 132 - Math.max(-60, Math.min(60, (f.vy || 0) * 5)); g.beginPath(); g.arc(256, y, 9, 0, 7); g.moveTo(247, y); g.lineTo(232, y); g.moveTo(265, y); g.lineTo(280, y); g.moveTo(256, y - 9); g.lineTo(256, y - 18); g.stroke(); this.ht.needsUpdate = true; }
  light(env, dir, col, k = 1) { this.scene.environment = env; this.scene.environmentIntensity = k; this.key.position.copy(dir).multiplyScalar(20).add(this.group.position); this.key.target.position.copy(this.group.position); this.key.color.copy(col); this.key.intensity = Math.PI * .8; }
}

// студийный свет: мягкие панели, отражаются в кузове длинными бликами
export function studioEnv(r, dark) {
  const s = new T.Scene(), g = new T.SphereGeometry(30, 32, 16); s.add(new T.Mesh(g, new T.ShaderMaterial({ side: T.BackSide, uniforms: { d: { value: dark ? 1 : 0 } }, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;uniform float d;void main(){float h=normalize(p).y;vec3 L=mix(vec3(.50,.52,.55),vec3(.92,.95,1.),smoothstep(-.25,.7,h));L=mix(L,vec3(.20,.21,.23),smoothstep(.16,.02,abs(h-.02))*.9);vec3 D=mix(vec3(.015,.018,.022),vec3(.05,.065,.085),smoothstep(-.1,.8,h));gl_FragColor=vec4(mix(L,D,d),1.);}' })));
  const P = (x, y, z, w, h, c, i) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  if (dark) { P(0, 14, 0, 3.4, 22, '#eaf3ff', 9); P(15, 7, 5, 2.2, 16, '#cfe6ff', 7); P(-15, 6, -4, 2.2, 18, '#ffd9b8', 6); P(3, 5, 17, 14, 1.0, '#ffffff', 6); P(0, 4, -17, 16, .8, '#9fd8ff', 5); }
  else { P(0, 15, 0, 6, 24, '#ffffff', 5.5); P(16, 9, 4, 4, 18, '#ffffff', 4); P(-16, 8, -3, 4, 20, '#f2f7ff', 3.4); P(0, 6, 18, 20, 1.6, '#ffffff', 4); P(0, -9, 0, 22, 22, '#dfe5ea', .5); }
  const pm = new T.PMREMGenerator(r), t = pm.fromScene(s, .012, .1, 100).texture; pm.dispose(); return t;
}
