// Настройка управления: профили, кривые, инверсия, клавиши, геймпад, сторона джойстика.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), KEY = 'aerionControls';
export const PRESET = {
  calm: { turn: 70, power: 65, soft: 60, roll: 60, cam: 70 },
  std: { turn: 100, power: 100, soft: 35, roll: 100, cam: 45 },
  sport: { turn: 140, power: 145, soft: 15, roll: 130, cam: 20 },
};
const MAP = { w: ['KeyW', 'ArrowUp'], s: ['KeyS', 'ArrowDown'], a: ['KeyA', 'ArrowLeft'], d: ['KeyD', 'ArrowRight'], up: ['KeyR', 'KeyE'], down: ['KeyF', 'KeyQ'], boost: ['ShiftLeft', 'ShiftRight'], hover: ['KeyH', 'Space'], land: ['KeyL'], chute: ['Enter'], cam: ['KeyC'], lights: ['KeyT'] };
const NAME = { w: 'Быстрее', s: 'Медленнее', a: 'Поворот влево', d: 'Поворот вправо', up: 'Выше', down: 'Ниже', boost: 'Форсаж', hover: 'Зависнуть', land: 'Посадка и взлёт', chute: 'Купола', cam: 'Камера', lights: 'Огни' };
const DEF = { preset: 'std', ...PRESET.std, dead: 8, invA: false, invT: false, follow: true, mouse: 'look', side: 'left', pad: true, legs: 'auto' };
const show = c => ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Пробел', Enter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'Shift правый' }[c] || c.replace(/^Key|^Digit/, '').replace('Numpad', 'Num '));

export class Controls {
  constructor() {
    this.o = { ...DEF }; this.map = structuredClone(MAP); this.axis = { turn: 0, go: 0, alt: 0, look: [0, 0] }; this.was = {};
    try { const j = JSON.parse(localStorage[KEY] || 'null'); if (j) { for (const k in DEF) if (typeof j.o?.[k] === typeof DEF[k]) this.o[k] = j.o[k]; for (const k in MAP) if (Array.isArray(j.map?.[k])) this.map[k] = j.map[k].filter(c => typeof c === 'string').slice(0, 2); } } catch { } this.index();
  }
  save() { try { localStorage[KEY] = JSON.stringify({ o: this.o, map: this.map }); } catch { } }
  index() { this.by = {}; for (const k in this.map) for (const c of this.map[k]) this.by[c] = k; }
  set(k, v) { this.o[k] = v; if (k in PRESET.std) this.o.preset = Object.keys(PRESET).find(p => Object.keys(PRESET[p]).every(q => PRESET[p][q] === this.o[q])) || 'own'; this.save(); this.onset?.(); }
  preset(p) { Object.assign(this.o, PRESET[p], { preset: p }); this.save(); this.onset?.(); }
  reset() { this.o = { ...DEF }; this.map = structuredClone(MAP); this.index(); this.save(); this.onset?.(); }
  // мёртвая зона и мягкость у центра: x -> x·(1-s) + x³·s
  curve(x) { const d = this.o.dead / 100, a = Math.abs(x), y = a <= d ? 0 : (a - d) / (1 - d), s = this.o.soft / 100; return Math.sign(x) * (y * (1 - s) + y * y * y * s); }
  // геймпад: левый стик ход и поворот, правый осмотр, курки высота
  poll(fire) {
    const A = this.axis; A.turn = A.go = A.alt = 0; A.look = [0, 0]; this.gp = null; if (!this.o.pad) return A; let P; try { P = navigator.getGamepads?.() || []; } catch { return A; }
    const g = [...P].find(p => p && p.connected && p.axes.length >= 2); if (!g) return A; this.gp = g.id.replace(/\s*\(.*$/, '').slice(0, 40); const b = i => g.buttons[i]?.value || 0;
    A.turn = -this.curve(g.axes[0]); A.go = -this.curve(g.axes[1]); A.alt = this.curve(b(7)) - this.curve(b(6)); A.look = [this.curve(g.axes[2] || 0), this.curve(g.axes[3] || 0)]; A.boost = b(0) > .5;
    for (const [i, a] of [[1, 'hover'], [2, 'land'], [3, 'cam'], [4, 'lights'], [9, 'pause']]) { const on = b(i) > .5; if (on && !this.was[i]) fire(a); this.was[i] = on; } const both = b(10) > .5 && b(11) > .5; if (both && !this.was.c) fire('chute'); this.was.c = both; return A;
  }
  // панель настроек
  ui(E, opts, range, tr, back) {
    const o = this.o, h3 = s => E('h3', { textContent: tr(s) }), pc = v => Math.round(v) + ' %', re = () => this.open(), ck = (k, t) => E('label', { className: 'ck' }, E('input', { type: 'checkbox', checked: o[k], onchange: e => this.set(k, e.target.checked) }), tr(t));
    const R = (n, k, a, b, st = 5) => range(n, a, b, o[k], pc, v => { this.set(k, v); mark(); }, st);
    const pr = opts([['calm', 'Спокойный'], ['std', 'Стандарт'], ['sport', 'Спорт'], ['own', 'Свой']], o.preset, v => { if (v !== 'own') { this.preset(v); re(); } }), mark = () => pr.childNodes.forEach((b, i) => b.classList.toggle('on', ['calm', 'std', 'sport', 'own'][i] === this.o.preset));
    const keys = E('div', { className: 'keys' }, ...Object.keys(NAME).map(k => E('div', {}, E('span', { textContent: tr(NAME[k]) }), ...[0, 1].map(i => E('button', { textContent: this.map[k][i] ? tr(show(this.map[k][i])) : '+', 'aria-label': tr(NAME[k]) + ': ' + (this.map[k][i] ? tr(show(this.map[k][i])) : tr('назначить')), onclick: e => { const b = e.currentTarget; if (this.cap) this.cap.b.classList.remove('wait'); b.classList.add('wait'); b.textContent = tr('Клавиша…'); this.cap = { b, k, i, done: re }; } })))));
    return [E('div', { className: 'opts' }, E('button', { textContent: '← ' + tr('Параметры'), onclick: back })), h3('Профиль управления'), pr,
      R('Скорость поворота', 'turn', 40, 180), R('Отклик тяги', 'power', 40, 180), R('Мягкость у центра', 'soft', 0, 80), R('Крен в повороте', 'roll', 0, 150), R('Инерция камеры', 'cam', 0, 100), R('Мёртвая зона джойстика', 'dead', 0, 25, 1),
      h3('Помощь пилоту'), ck('follow', 'Держать высоту над склоном'), E('small', { textContent: tr('Если выключить, машина держит абсолютную высоту и поднимается только при угрозе столкновения.') }), ck('invA', 'Инверсия высоты'), ck('invT', 'Инверсия поворота'),
      h3('Ножки'), opts([['auto', 'Сами'], ['out', 'Выпущены'], ['in', 'Убраны']], o.legs, v => this.set('legs', v)),
      h3('Мышь и палец по экрану'), opts([['look', 'Осмотр'], ['steer', 'Поворот и высота']], o.mouse, v => this.set('mouse', v)), h3('Джойстик на экране'), opts([['left', 'Слева'], ['right', 'Справа']], o.side, v => this.set('side', v)),
      h3('Геймпад'), ck('pad', 'Использовать геймпад'), E('small', { textContent: this.gp ? tr('Подключён') + ': ' + this.gp + '. ' + tr('Левый стик: ход и поворот. Правый: осмотр. Курки: высота. A форсаж, B зависнуть, X посадка, Y камера, LB огни, оба стика вместе: купола.') : tr('Нажмите любую кнопку на геймпаде. Левый стик: ход и поворот. Правый: осмотр. Курки: высота.') }),
      h3('Клавиши'), keys, E('small', { textContent: tr('Нажмите на клавишу в списке и затем новую на клавиатуре. Esc отменяет.') }), E('div', { className: 'opts' }, E('button', { textContent: tr('Сбросить всё'), onclick: () => { this.reset(); re(); } }))];
  }
  // перехват клавиши для переназначения; true, если событие занято
  capture(e) { const c = this.cap; if (!c) return false; e.preventDefault(); this.cap = null; if (e.code !== 'Escape') { for (const k in this.map) this.map[k] = this.map[k].filter(x => x !== e.code); const L = this.map[c.k]; L[Math.min(c.i, L.length)] = e.code; this.map[c.k] = L.filter(Boolean).slice(0, 2); this.index(); this.save(); } c.done(); return true; }
  label(k) { return show(this.map[k][0] || '—'); }
}
