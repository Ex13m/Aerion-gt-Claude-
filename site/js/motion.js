// Плавность: сглаживание траектории, кубический B-сплайн, пружины без перелёта.
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
export const ss = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Гауссово окно на отрезке [A,B). odd: отражение с сохранением концов, иначе зеркальное. w: веса
export function gauss(F, A, B, sg, odd = 1, w = null) {
  const R = Math.ceil(sg * 3), K = Array.from({ length: R + 1 }, (_, k) => Math.exp(-k * k / (2 * sg * sg))), o = new Float64Array(B - A), n = B - 1;
  const at = j => { if (j < A) { const m = Math.min(n, 2 * A - j); return odd ? 2 * F[A] - F[m] : F[m]; } if (j > n) { const m = Math.max(A, 2 * n - j); return odd ? 2 * F[n] - F[m] : F[m]; } return F[j]; };
  for (let i = A; i < B; i++) { let s = 0, q = 0; for (let k = -R; k <= R; k++) { const j = i + k, g = K[Math.abs(k)] * (w ? w[cl(j < A ? 2 * A - j : j > n ? 2 * n - j : j, A, n)] : 1); s += g * at(j); q += g; } o[i - A] = s / q; } return o;
}
// значение и производная равномерного кубического B-сплайна
export function bs(F, i, u, a, b) { const p = F[cl(i - 1, a, b)], q = F[cl(i, a, b)], r = F[cl(i + 1, a, b)], s = F[cl(i + 2, a, b)], v = 1 - u; return (v * v * v * p + (3 * u * u * u - 6 * u * u + 4) * q + (3 * v * v * v - 6 * v * v + 4) * r + u * u * u * s) / 6; }
export function db(F, i, u, a, b) { const p = F[cl(i - 1, a, b)], q = F[cl(i, a, b)], r = F[cl(i + 1, a, b)], s = F[cl(i + 2, a, b)], v = 1 - u; return (-v * v * p + (3 * u * u - 4 * u) * q + (-3 * v * v + 4 * v) * r + u * u * s) / 2; }

// Критически задемпфированная пружина: скорость непрерывна, перелёта нет, шаг кадра не важен
export class Spring {
  constructor(n = 1, x = 0) { this.x = new Float64Array(n).fill(x); this.v = new Float64Array(n); }
  set(t, v) { for (let i = 0; i < this.x.length; i++) { this.x[i] = t[i] ?? t; this.v[i] = v ? v[i] : 0; } return this; }
  to(t, T, dt) { const w = 2 / T, e = Math.exp(-w * dt); for (let i = 0; i < this.x.length; i++) { const g = t[i] ?? t, d = this.x[i] - g, c = this.v[i] + w * d; this.x[i] = g + (d + c * dt) * e; this.v[i] = (this.v[i] - w * c * dt) * e; } return this; }
}

// Ровный шаг времени: короткие заикания кадров не превращаются в рывки картинки
export class Clock { constructor() { this.e = 1 / 60; this.debt = 0; } step(raw) { const r = Math.min(raw, .1); this.e += (r - this.e) * (Math.abs(r - this.e) > .02 ? .25 : .08); this.debt += r - this.e; const fix = cl(this.debt * .08, -.004, .004); this.debt -= fix; return Math.max(.001, this.e + fix); } }
