// AERION GT: загрузка сборки, материалы, двери, роторы, разборка на узлы, купола, экраны.
import * as T from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/meshopt_decoder.module.js';
import { inflate } from './world.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const PAINT = [['Лунный титан', '#c5cad0', .94, .23], ['Графит', '#30343a', .90, .25], ['Полярный синий', '#12406f', .86, .24], ['Медь', '#b0623a', .92, .25], ['Белый лёд', '#eceff1', .12, .30]];
export const TRIM = [['Жемчуг', '#e6dfd3', '#b98a55'], ['Коньяк', '#8a4526', '#e0b48a'], ['Графит', '#2a2c31', '#8d949c']];
export const ACCENT = [['Ледяной синий', '#6fd6ff'], ['Аметист', '#9a7bff'], ['Шампань', '#ffc67a'], ['Изумруд', '#46e6a0']];

// узел: смещение в разобранном виде, задержка
const EX = {
  canopy: [0, 2.55, 0, 0], doorL: [2.1, 1.35, 0, .04], doorR: [-2.1, 1.35, 0, .04], nose: [0, .95, 1.75, .10], hatchF: [0, 1.55, 2.0, .06], tail: [0, .95, -1.75, .10], hatchR: [0, 1.55, -2.0, .06],
  seat: [0, 1.30, 0, .16], dash: [0, 1.15, .35, .18], console: [0, 1.02, 0, .20], stick: [0, 1.36, 0, .18], pedals: [0, .85, .55, .20], sill: [0, .42, 0, .26], tub: [0, .60, 0, .24], avionics: [0, 1.0, 1.0, .22], chuteF: [0, 1.25, 1.65, .14], chuteR: [0, 1.25, -1.65, .14],
  lights: [0, .06, 0, .30], lip: [0, -.16, 0, .30], frame: [0, .14, 0, .30], cables: [0, -.12, 0, .32], battery: [0, -.52, 0, .34], under: [0, -.98, 0, .30], splitter: [0, -1.24, 0, .26], skids: [0, -1.36, 0, .22],
};
export const NODES = [ // подпись, узел, локальная точка
  ['Панорамный фонарь', 'canopy', [0, 1.44, .3]], ['Двери-крылья', 'doorL', [.85, .95, 0]], ['Носовая панель', 'nose', [.5, .78, 2.55]], ['Кормовая панель', 'tail', [-.55, .84, -2.5]],
  ['Четыре кресла', 'seat_FL', [0, .95, -.45]], ['Приборы', 'dash', [.3, .8, 1.15]], ['Два ротора на канал', 'rotorA_FL', [0, .05, 0]], ['Электромотор', 'motor_FR', [0, .45, 0]], ['Кольцевой канал', 'ductR_RL', [.5, .5, 0]],
  ['Парашют', 'chuteR', [0, .6, -2.5]], ['Силовой каркас', 'frame', [-1.6, .45, 1.95]], ['Углеродная ванна', 'tub', [-.75, .5, -.5]], ['Батарея, 14 модулей', 'battery', [.7, .18, .6]], ['Днище', 'under', [-1.5, .2, -1.9]], ['Сплиттер', 'splitter', [1.4, .11, 2.4]],
];

export class GT {
  constructor() { this.group = new T.Group(); this.n = {}; this.home = {}; this.spin = [0, 0, 0, 0]; this.s = {}; this.scene = new T.Scene(); this.scene.add(this.group); }
  async load(get, lite) {
    const b = await inflate((await get(lite ? 'data/gt-lite.json' : 'data/gt.json')).z); await MeshoptDecoder.ready;
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer, ''), root = g.scene.children[0];
    this.mats = this.materials(); this.group.add(root);
    for (const n of root.children) { this.n[n.name] = n; this.home[n.name] = n.position.clone(); n.traverse(o => { if (o.isMesh) { o.material = this.mats[o.material.name] || this.mats.Dark; if (o.material === this.mats.Glass) o.renderOrder = 50; } }); }
    this.mans = Object.values(this.n).filter(n => n.name.startsWith('manikin')); this.mans.forEach(m => m.visible = false);
    this.hidden = ['battery', 'cables', 'frame', 'avionics', 'chuteF', 'chuteR'].map(k => this.n[k]);
    this.key = new T.DirectionalLight(0xffffff, 1); this.scene.add(this.key, this.key.target); this.extra(); this.finish(0, 0, 0); this.screens();
  }
  materials() {
    const ao = m => { m.vertexColors = true; m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <aomap_fragment>', 'float A=vColor.r;reflectedLight.indirectDiffuse*=A;reflectedLight.indirectSpecular*=mix(A,1.,.18);reflectedLight.directDiffuse*=mix(A,1.,.45);reflectedLight.directSpecular*=smoothstep(.12,.62,A);\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=mix(A,1.,.3);\n#endif'); }; return m; };
    const S = (c, m, r, o = {}) => ao(new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r, ...o })), E = (c, i) => { const m = new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) }); m.userData = { c: new T.Color(c), i }; return m; };
    const glass = new T.MeshPhysicalMaterial({ color: '#0a1016', metalness: 0, roughness: .025, ior: 1.55, transparent: true, opacity: .40, side: T.DoubleSide, depthWrite: false, envMapIntensity: 1.25 });
    glass.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a=clamp(diffuseColor.a+dot(totalSpecular,vec3(.34)),0.,1.);\n#include <opaque_fragment>'); };
    return {
      Paint: ao(new T.MeshPhysicalMaterial({ color: '#c5cad0', metalness: .94, roughness: .24, clearcoat: 1, clearcoatRoughness: .035 })), Inner: S('#23262a', .4, .62), Dark: S('#101215', .35, .40), Carbon: S('#15171a', .35, .33), Gloss: S('#07080a', .3, .12), Chrome: S('#e6e8ea', 1, .08), Metal: S('#9aa0a7', 1, .32), Blade: S('#b9bec4', 1, .24), Glass: glass,
      LampFront: E('#f3f8ff', 5), LampHead: E('#eef6ff', 5), LampRear: E('#ff140c', 4), LampTurn: E('#ff7a10', 0), LampTail: E('#ffffff', 2), Port: E('#ff1e14', 1.6), Starboard: E('#12d862', 1.6), Ring: E('#6fd6ff', 2.4), Glow: E('#6fd6ff', 1.1), Signal: S('#ff631f', 0, .42, { emissive: '#ff4a0a', emissiveIntensity: .35 }),
      Leather: S('#e6dfd3', 0, .50), Quilt: S('#e6dfd3', 0, .47), Suede: S('#17191c', 0, .95), Thread: S('#b98a55', 0, .6), Belt: S('#15181c', 0, .7), Cell: S('#27333f', .55, .36), Fabric: S('#e9e4da', 0, .8), Manikin: S('#b7c3cf', 0, .5),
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
    // купола
    const G = 28, R = 9, mk = () => { const P = [], C = [], I = []; const o = new T.Color('#ff5a1c'), w = new T.Color('#f4f2ee'), b = new T.Color('#1b6d9c'); for (let j = 0; j <= R; j++) for (let i = 0; i <= G * 3; i++) { const a = i / (G * 3) * 6.2832, v = j / R, f = v * 1.62, u = 1 - .045 * (1 - Math.abs((i % 3) - 1.5) / 1.5) * Math.sin(Math.min(f, 1.5)), r = Math.sin(f) * u; P.push(Math.cos(a) * r, Math.cos(f) * .74 * (2 - u), Math.sin(a) * r); const gore = Math.floor(i / 3) % 2, c = v > .70 && v < .82 ? b : gore ? w : o; C.push(c.r, c.g, c.b); } const W = G * 3 + 1; for (let j = 0; j < R; j++) for (let i = 0; i < G * 3; i++) { if (j === 0 && 0) continue; const p = j * W + i; I.push(p, p + 1, p + W, p + 1, p + W + 1, p + W); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
    const cg = mk(), cm = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75, side: T.DoubleSide }); cm.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*irr*.0;\n#include <opaque_fragment>').replace('irr', '1.'); };
    const lm = new T.LineBasicMaterial({ color: '#c9d2da', transparent: true, opacity: .75 });
    this.chutes = [1, -1].map(s => { const q = new T.Group(), c = new T.Mesh(cg, cm), l = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(new Float32Array(G * 6), 3)), lm); q.add(c, l); this.group.add(q); q.visible = false; l.frustumCulled = false; return { q, c, l, s }; }); this.G = G;
    // пятно тени под машиной
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), im = x.createImageData(128, 128); const sd = (X, Z) => { let d = 9; for (const [a, b] of [[1.07, 1.97], [-1.07, 1.97], [1.07, -2], [-1.07, -2]]) d = Math.min(d, Math.hypot(X - a, Z - b) - .72); const bx = Math.max(Math.abs(X) - .9, 0), bz = Math.max(Math.abs(Z) - 2.6, 0); return Math.min(d, Math.hypot(bx, bz)); };
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const d = sd((i / 127 - .5) * 6.4, (j / 127 - .5) * 8.4); im.data[(j * 128 + i) * 4 + 3] = 255 * ss(.95, -.35, d); } x.putImageData(im, 0, 0);
    this.blob = new T.Mesh(new T.PlaneGeometry(6.4, 8.4).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false, color: 0 })); this.blob.renderOrder = 1; this.scene.add(this.blob);
  }
  screens() {
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new T.CanvasTexture(c); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return [c.getContext('2d'), t]; };
    [this.s1, this.t1] = mk(1024, 256);[this.s2, this.t2] = mk(512, 192);[this.s3, this.t3] = mk(256, 256); this.mats.Screen.map = this.t1; this.mats.Screen2.map = this.t2; this.mats.Screen3.map = this.t3; for (const m of ['Screen', 'Screen2', 'Screen3']) this.mats[m].color.setScalar(1.25); this.paintScreens({ spd: 0, alt: 0, hdg: 84, bank: 0, pitch: 0 });
  }
  paintScreens(f) {
    const g = this.s1, A = '#' + this.accent.getHexString(), F = (n, w = 400) => `${w} ${n}px Inter,Arial`; g.fillStyle = '#05090e'; g.fillRect(0, 0, 1024, 256);
    // авиагоризонт
    g.save(); g.beginPath(); g.roundRect(250, 18, 300, 220, 18); g.clip(); g.translate(400, 128); g.rotate(-f.bank); g.translate(0, f.pitch * 260); let q = g.createLinearGradient(0, -200, 0, 0); q.addColorStop(0, '#0d3d74'); q.addColorStop(1, '#3f8fcb'); g.fillStyle = q; g.fillRect(-400, -400, 800, 400); g.fillStyle = '#4a3325'; g.fillRect(-400, 0, 800, 400); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(-400, 0); g.lineTo(400, 0); for (let i = -4; i <= 4; i++) if (i) { g.moveTo(-(i % 2 ? 22 : 42), i * 24); g.lineTo(i % 2 ? 22 : 42, i * 24); } g.stroke(); g.restore();
    g.strokeStyle = '#ff631f'; g.lineWidth = 5; g.beginPath(); g.moveTo(330, 128); g.lineTo(372, 128); g.lineTo(384, 140); g.moveTo(470, 128); g.lineTo(428, 128); g.lineTo(416, 140); g.stroke();
    g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = F(68); g.fillText(Math.round(f.spd), 132, 140); g.fillText(Math.round(f.alt), 672, 140); g.font = F(20); g.fillStyle = '#8fa3b5'; g.fillText('км/ч', 132, 178); g.fillText('м', 672, 178); g.fillStyle = A; g.font = F(24); g.fillText(String(Math.round(f.hdg + 360) % 360).padStart(3, '0') + '°', 400, 46);
    g.strokeStyle = '#1c2a36'; g.lineWidth = 9; g.beginPath(); g.arc(132, 124, 96, 2.4, 7.02); g.stroke(); g.strokeStyle = A; g.beginPath(); g.arc(132, 124, 96, 2.4, 2.4 + 4.62 * clamp(f.spd / 320, .004, 1)); g.stroke();
    g.textAlign = 'left'; g.font = F(20); g.fillStyle = '#8fa3b5'; g.fillText('Роторы', 810, 50); for (let i = 0; i < 4; i++) { const x = 838 + (i % 2) * 84, y = 104 + (i >> 1) * 84; g.strokeStyle = '#1c2a36'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, 28, 0, 7); g.stroke(); g.strokeStyle = A; g.beginPath(); g.arc(x, y, 28, -1.57, -1.57 + 6.28 * clamp((f.thr ?? .5) + Math.sin(i * 2) * .02)); g.stroke(); g.fillStyle = '#fff'; g.font = F(18); g.textAlign = 'center'; g.fillText(Math.round(100 * (f.thr ?? .5)), x, y + 6); g.textAlign = 'left'; } this.t1.needsUpdate = true;
    const h = this.s2; h.fillStyle = '#05090e'; h.fillRect(0, 0, 512, 192); h.strokeStyle = '#1b3444'; h.lineWidth = 2; for (let i = 0; i < 7; i++) { h.beginPath(); for (let x = 0; x <= 330; x += 10) h.lineTo(x, 20 + i * 26 + Math.sin(x * .02 + i * 1.3) * 12 + Math.sin(x * .05 + i) * 5); h.stroke(); } h.strokeStyle = A; h.lineWidth = 4; h.beginPath(); h.moveTo(20, 170); h.bezierCurveTo(120, 150, 130, 60, 300, 30); h.stroke(); h.fillStyle = '#ff631f'; h.beginPath(); h.arc(136, 112, 8, 0, 7); h.fill(); h.fillStyle = '#fff'; h.font = F(40); h.fillText(Math.round(f.bat ?? 82) + ' %', 366, 80); h.fillStyle = '#8fa3b5'; h.font = F(19); h.fillText('Батарея', 366, 110); h.fillStyle = '#1c2a36'; h.fillRect(366, 130, 120, 9); h.fillStyle = A; h.fillRect(366, 130, 1.2 * (f.bat ?? 82), 9); this.t2.needsUpdate = true;
    const k = this.s3; k.fillStyle = '#05090e'; k.fillRect(0, 0, 256, 256); for (const [x, v] of [[70, 21], [186, 22]]) { k.strokeStyle = '#1c2a36'; k.lineWidth = 9; k.beginPath(); k.arc(x, 120, 46, 2.4, 7); k.stroke(); k.strokeStyle = A; k.beginPath(); k.arc(x, 120, 46, 2.4, 5.2); k.stroke(); k.fillStyle = '#fff'; k.font = F(30); k.textAlign = 'center'; k.fillText(v + '°', x, 131); } k.font = F(17); k.fillStyle = '#8fa3b5'; k.fillText('Климат', 128, 214); this.t3.needsUpdate = true;
  }

  // состояние кадра: doors, ex, gear, thr, lights, brake, turn, man, chute, inside, shadowY
  pose(o, dt = 0, t = 0) {
    const n = this.n, H = this.home, M = this.mats, e = o.ex || 0, put = (k, x, y, z) => n[k].position.set(H[k].x + x, H[k].y + y, H[k].z + z);
    const lift = 1.38 * ss(0, .5, e); this.lift = lift;
    for (const k in EX) { const [x, y, z, d] = EX[k], u = ss(d, d + .62, e); if (n[k]) put(k, x * u, y * u + lift, z * u); else for (const q of ['FL', 'FR', 'RL', 'RR']) if (n[k + '_' + q]) put(k + '_' + q, x * u, y * u + lift, z * u); }
    [['FL', 1, 1], ['FR', -1, 1], ['RL', 1, -1], ['RR', -1, -1]].forEach(([q, sx, sz], i) => {
      const u = ss(.14, .74, e), v = ss(.34, .96, e), r = (o.rot?.[i] ?? 1) * (o.thr ?? 0); this.spin[i] += dt * r * (17 + i * .13) * (i % 3 ? -1 : 1); const X = sx * .95 * u, Z = sz * .80 * u, D = (sz > 0 ? 'ductF_' : 'ductR_') + q;
      put(D, X, lift + .02 * u, Z); put('motor_' + q, X, lift + .30 * v, Z); put('rotorB_' + q, X, lift - .34 * v, Z); put('rotorA_' + q, X, lift + .86 * v, Z); n['rotorA_' + q].rotation.y = this.spin[i]; n['rotorB_' + q].rotation.y = -this.spin[i] * .8;
    });
    const d = o.doors || 0, a = 1.32 * ss(0, 1, d) * (1 - ss(0, .3, e) * .0); n.doorL.rotation.z = a; n.doorR.rotation.z = -a; n.doorL.position.y += .05 * d; n.doorR.position.y += .05 * d;
    n.skids.position.y += .17 * (1 - (o.gear ?? 1)) * (1 - e);
    this.hidden.forEach(h => h.visible = e > .001 || !!d); n.stick.rotation.set(-(o.sy || 0) * .25, 0, -(o.sx || 0) * .28);
    this.discM.uniforms.k.value = ss(.35, .9, o.thr ?? 0) * (1 - e); this.discM.uniforms.t.value = t;
    this.mans.forEach(m => { m.visible = !!o.man; const k = (o.man || 180) / 180; m.scale.setScalar(k); m.position.y = H[m.name].y + .10 * (1 - k) + lift + EX.seat[1] * ss(EX.seat[3], EX.seat[3] + .62, e); m.position.z = H[m.name].z - .06 * (1 - k); });
    // огни
    const L = o.lights ?? 1, em = (k, i) => M[k].color.copy(M[k].userData.c).multiplyScalar(i), pulse = o.hover ? .72 + .38 * Math.sin(t * 2.2) : 1, bl = (t % 1.5) < .09 || ((t % 1.5) > .18 && (t % 1.5) < .25);
    em('LampFront', L ? 4 + L * 2.2 : .25); em('LampHead', L > 1 ? 13 : L ? 2 : .3); em('LampRear', (L ? 2.6 : .25) + (o.brake || 0) * 7); em('LampTail', L ? 1.4 + (bl ? 14 : 0) : .1); em('Port', L ? 1.5 : .2); em('Starboard', L ? 1.4 : .2); const tn = o.turn && (t % .8) < .45; em('LampTurn', tn ? 6 : .5);
    M.Ring.userData.c = M.Glow.userData.c = this.accent; em('Ring', (L ? 2.3 : .5) * pulse); em('Glow', (o.inside ? .62 : 1.25) * (L ? 1 : .6)); M.Glass.opacity = o.inside ? .10 : .42;
    // купола
    const c = o.chute || 0; for (const q of this.chutes) { q.q.visible = c > .001; if (!q.q.visible) continue; const y = 1 + 8.6 * ss(0, .42, c), r = .16 + 2.95 * ss(.26, .78, c) * (1 + .09 * Math.sin(c * 26) * (1 - ss(.7, 1, c))), z = q.s * (2.24 + .95 * ss(.3, .9, c)), w = Math.sin(t * 1.1 + q.s) * .10 * ss(.5, 1, c); q.c.position.set(w * 3, y, z); q.c.scale.set(r, r * (.62 + .5 * ss(.4, .85, c)), r); q.c.rotation.z = -w * .5; const P = q.l.geometry.attributes.position.array; for (let i = 0; i < this.G; i++) { const a = i / this.G * 6.2832, k = i * 6; P[k] = .16 * Math.sign(Math.cos(a)); P[k + 1] = .72; P[k + 2] = q.s * 2.3; P[k + 3] = w * 3 + Math.cos(a) * r; P[k + 4] = y - .04 * r; P[k + 5] = z + Math.sin(a) * r; } q.l.geometry.attributes.position.needsUpdate = true; }
    n.hatchF.visible = n.hatchR.visible = c < .02;
  }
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
