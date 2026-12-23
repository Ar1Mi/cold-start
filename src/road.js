// Геометрия трассы: чистая математика без графики. s — метры вдоль дороги, d — вбок (+ вправо).
import { clamp, lerp, smooth, noise2 } from './util.js';

export const LENGTH = 20000;      // физическая длина пути до дома, м
export const SCALE = 15;          // 1 км дороги = 15 «сюжетных» км; время сжато так же
export const HALF = 3.8;          // половина ширины полотна
export const S_MIN = -500, S_MAX = LENGTH + 500;
export const START_S = 60, HOME_S = LENGTH - 60;

export const POIS = [
  { id: 'start', s: START_S, side: 1, half: 40, depth: 34, name: 'Вильковск' },
  { id: 'nafta1', s: 3200, side: 1, half: 46, depth: 44, name: 'Заправка НАФТА', kind: 'fuel' },
  { id: 'lake', s: 7800, side: 1, half: 34, depth: 26, name: 'Стоянка у озера', kind: 'rest' },
  { id: 'cafe', s: 10400, side: 1, half: 46, depth: 44, name: 'Придорожное кафе «У Марты»', kind: 'cafe' },
  { id: 'nafta2', s: 14000, side: 1, half: 46, depth: 44, name: 'Заправка НАФТА', kind: 'fuel' },
  { id: 'home', s: HOME_S, side: 1, half: 40, depth: 34, name: 'Белая Гура — дом', kind: 'home' },
];
export const TOWNS = [
  { a: S_MIN, b: 480, name: 'Вильковск', big: true },
  { a: 5600, b: 6200, name: 'Старые Липки' },
  { a: 16300, b: 16900, name: 'Каменка' },
  { a: LENGTH - 520, b: S_MAX, name: 'Белая Гура', big: true },
];
export const LAKE = { s: 7800, d: 118, rs: 95, rd: 74 };
export const townAt = (s) => TOWNS.find((t) => s >= t.a && s <= t.b);

const TERMS = [[0.55, 2600, 0], [0.28, 900, 1.3], [0.05, 330, 0.4]];
const headingAt = (s) => TERMS.reduce((h, [a, l, p]) => h + a * Math.sin((s / l) * Math.PI * 2 + p), 0);
export const elevation = (s) => 6 * Math.sin((s / 1900) * Math.PI * 2) + 2.2 * Math.sin((s / 610) * Math.PI * 2 + 1);

const STEP = 4, S0 = S_MIN - 1400, N = Math.ceil((S_MAX + 1400 - S0) / STEP) + 2;
const X = new Float64Array(N), Z = new Float64Array(N);
for (let i = 1; i < N; i++) {
  const h = headingAt(S0 + (i - 0.5) * STEP);
  X[i] = X[i - 1] + Math.sin(h) * STEP;
  Z[i] = Z[i - 1] - Math.cos(h) * STEP;
}

/** Точка в мировых координатах для (s, d). */
export function at(s, d = 0) {
  const f = clamp((s - S0) / STEP, 0, N - 1.001), i = Math.floor(f), t = f - i, h = headingAt(s);
  return { x: lerp(X[i], X[i + 1], t) + Math.cos(h) * d, z: lerp(Z[i], Z[i + 1], t) + Math.sin(h) * d, h };
}
/** Обратная проекция: мировые x,z -> s,d. Нужна близкая догадка s. */
export function project(x, z, s) {
  let p;
  for (let i = 0; i < 5; i++) {
    p = at(s);
    const ds = (x - p.x) * Math.sin(p.h) - (z - p.z) * Math.cos(p.h);
    s += ds;
    if (Math.abs(ds) < 1e-3) break;
  }
  p = at(s);
  return { s, d: (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h), h: p.h };
}

/** 0..1 — насколько место расчищено под площадку. */
export function flatness(s, d) {
  let f = 0;
  for (const p of POIS) {
    if (Math.abs(s - p.s) > p.half + 25) continue;
    const e = d * p.side;
    if (e > 0) f = Math.max(f, (1 - smooth(p.half, p.half + 14, Math.abs(s - p.s))) * (1 - smooth(p.depth, p.depth + 14, e)));
  }
  return f;
}
export function ground(s, d) {
  const a = Math.abs(d), base = elevation(s);
  if (a < HALF) return base;
  const bank = 0.34 * smooth(HALF, 5, a) * (1 - smooth(5.4, 7.2, a)) * (0.7 + 0.6 * noise2(s / 7, d > 0 ? 3 : 9));
  const ditch = -0.55 * smooth(5.6, 7.6, a) * (1 - smooth(8.5, 13, a));
  const town = townAt(s) ? 0.25 : 1;
  const hills = smooth(10, 70, a) * (noise2(s / 85, d / 85 + 40) * 9 - 2.5) * town
    + smooth(7, 16, a) * (noise2(s / 13, d / 13) - 0.4) * 0.8 * town;
  const h = base + (bank + ditch + hills) * (1 - flatness(s, d));
  if (d > 30 && Math.abs(s - LAKE.s) < 170) { // чаша озера у стоянки
    const q = Math.hypot((s - LAKE.s) / LAKE.rs, (d - LAKE.d) / LAKE.rd);
    return lerp(h, elevation(LAKE.s) - 1.6, 1 - smooth(0.92, 1.3, q));
  }
  return h;
}
export function forest(s) {
  if (townAt(s)) return 0;
  return smooth(0.32, 0.52, noise2(s / 420, 77));
}
/** Лёд участками; в городах посыпано песком. */
export const ice = (s) => (townAt(s) ? 0 : smooth(0.62, 0.74, noise2(s / 75, 5)));
/** Сцепление. snow — заснеженность полотна 0..1 */
export function grip(s, d, snow) {
  if (Math.abs(d) > HALF + 0.3) return lerp(0.3, 0.42, flatness(s, d));
  return lerp(lerp(0.82, 0.44, snow), 0.19, ice(s) * 0.9);
}
export const kmLeft = (s) => Math.max(0, Math.round(((HOME_S - s) / 1000) * SCALE));
