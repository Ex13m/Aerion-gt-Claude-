// Музыка, голос гида, тяга роторов (синтез).
export class Sound {
  constructor() { this.musicOn = false; this.voiceOn = true; this.vol = { music: .32, thrust: .27 }; this.m = new Audio(); this.m.loop = true; this.m.preload = 'none'; this.m.src = 'audio/music.mp3'; this.m.volume = this.vol.music; this.v = new Audio(); this.v.preload = 'auto'; }
  // запись целиком в память: перемотка работает на любом хостинге
  url(src) { this.bl ??= new Map(); if (!this.bl.has(src)) this.bl.set(src, fetch(src).then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' }))).catch(() => src)); return this.bl.get(src); }
  music(on) { this.musicOn = on; this.m.volume = this.vol.music; on ? this.m.play().catch(() => { }) : this.m.pause(); return on; }
  duck(d) { this.m.volume = this.vol.music * (d ? .45 : 1); }
  ctx() {
    if (this.a) { this.a.resume?.(); return this.a; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; const a = this.a = new A(), out = this.out = a.createGain(); out.gain.value = 0; out.connect(a.destination);
    const n = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .96 + (Math.random() * 2 - 1) * .3; d[i] = b; } const s = a.createBufferSource(); s.buffer = n; s.loop = true; const f = this.air = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = .5; const g = this.airG = a.createGain(); g.gain.value = .5; s.connect(f).connect(g).connect(out); s.start();
    this.os = [[1, 'triangle', .16], [2.01, 'sine', .10], [3.98, 'sine', .05], [.5, 'sawtooth', .05]].map(([k, t, v]) => { const o = a.createOscillator(), q = a.createGain(), l = a.createBiquadFilter(); o.type = t; q.gain.value = v; l.type = 'lowpass'; l.frequency.value = 1400; o.connect(l).connect(q).connect(out); o.start(); return [o, k]; }); return a;
  }
  thrust(thr, spd, inside) { if (!this.a) return; const t = this.a.currentTime, f = 92 + thr * 150 + spd * 40; this.os.forEach(([o, k]) => o.frequency.setTargetAtTime(f * k, t, .12)); this.air.frequency.setTargetAtTime(260 + spd * 1700 + thr * 300, t, .15); this.airG.gain.setTargetAtTime(.25 + spd * 1.3, t, .15); this.out.gain.setTargetAtTime(this.vol.thrust * thr * (inside ? .35 : .8), t, .1); }
  quiet() { if (this.a) this.out.gain.setTargetAtTime(0, this.a.currentTime, .15); }
  // запись гида или голос устройства, если записи нет
  say(src, at, text, lang) {
    this.hush(); this.cur = src; if (!this.voiceOn) return; if (src) { const t0 = performance.now(), id = this.id = (this.id || 0) + 1; this.url(src).then(u => { if (id !== this.id) return; if (this.v.src !== u) this.v.src = u; const go = () => { const t = Math.max(0, at + (performance.now() - t0) / 1000); if (Math.abs(this.v.currentTime - t) > .3) this.v.currentTime = t; this.v.play().catch(() => { }); }; this.v.readyState > 0 ? go() : this.v.addEventListener('loadedmetadata', go, { once: true }); }); this.duck(1); }
    else if (text && at < 1 && window.speechSynthesis) { const u = new SpeechSynthesisUtterance(text); u.lang = lang === 'en' ? 'en-GB' : 'ru-RU'; u.rate = 1.02; speechSynthesis.speak(u); }
  }
  hush() { this.id = (this.id || 0) + 1; this.v.pause(); window.speechSynthesis?.cancel(); this.duck(0); }
}
