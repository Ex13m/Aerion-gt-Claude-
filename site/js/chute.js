// Спасение: моторы отключаются, свободное падение, отстрел двух куполов, раскрытие, спуск.
import { ss } from './motion.js';
export const SHOTS = [.95, 1.22];                     // секунды после команды, на которых срабатывают пиропатроны
export const LINE = .50, OPEN = 1.05;                 // вытягивание строп и хлопок купола после своего отстрела
export const DONE = SHOTS[1] + 1.9;                   // оба купола наполнены
const V = 6.2, G = 9.81;                              // скорость снижения под куполами, м/с
export const fill = s => ss(LINE, LINE + 1.15, s) ** 1.25;
// вертикальная скорость: до раскрытия машина действительно падает с ускорением g
export function fall(vy, t, dt) { let f = 0; for (const s of SHOTS) f += fill(t - s) / 2; const k = .0016 + (G / (V * V) - .0016) * f; return vy + (-G - k * vy * Math.abs(vy)) * dt; }
export function rate(t) { let f = 0; for (const s of SHOTS) f += fill(t - s) / 2; return f; }
const E = [[0, 'cut'], [SHOTS[0], 'shot'], [SHOTS[1], 'shot'], [SHOTS[0] + OPEN, 'open'], [SHOTS[1] + OPEN, 'open']];
export const events = (a, b) => E.filter(e => a < e[0] + 1e-6 && b >= e[0] + 1e-6 && a !== b).map(e => e[1]);
// готовая кривая падения для показа: высота, скорость, перегрузка по времени
export function curve(T = 16, dt = 1 / 120) { const n = Math.ceil(T / dt) + 1, y = new Float32Array(n), v = new Float32Array(n), g = new Float32Array(n); g[0] = 1; for (let i = 1; i < n; i++) { v[i] = fall(v[i - 1], i * dt, dt); y[i] = y[i - 1] + v[i] * dt; g[i] = (v[i] - v[i - 1]) / dt / G + 1; } const at = (A, t) => { const f = Math.min(n - 1.001, Math.max(0, t / dt)), i = f | 0; return A[i] + (A[i + 1] - A[i]) * (f - i); }; return { y: t => at(y, t), v: t => at(v, t), g: t => at(g, t) }; }
