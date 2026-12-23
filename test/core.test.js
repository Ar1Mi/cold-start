import test from 'node:test';
import assert from 'node:assert/strict';
import { Car } from '../src/car.js';
import { CARS } from '../src/data.js';
import * as R from '../src/road.js';

const DT = 1 / 120;
const mk = (i, f = []) => { const c = new Car(CARS[i], f); c.ign = 2; c.rpm = 800; c.temp = 85; c.hand = false; c.fuel = 40; return c; };
const env = (mu = 0.8) => ({ mu, drag: 0, slope: 0 });
const run = (c, inp, t, e = env()) => { for (let i = 0; i < t / DT; i++) c.drive(inp, e, DT); };

test('проекция на дорогу обратима', () => {
  for (let s = 0; s <= R.LENGTH; s += 517) for (const d of [-60, -2, 0, 3, 40]) {
    const p = R.at(s, d), q = R.project(p.x, p.z, s + 6);
    assert.ok(Math.abs(q.s - s) < 0.3 && Math.abs(q.d - d) < 0.3, `${s},${d} -> ${q.s},${q.d}`);
  }
});
test('все машины разгоняются и тормозят', () => {
  for (let i = 0; i < CARS.length; i++) {
    const c = mk(i);
    run(c, { gas: 1, brake: 0, steer: 0 }, 18);
    assert.ok(c.kmh > 80 && c.kmh < 220, `${c.spec.id}: ${c.kmh}`);
    run(c, { gas: 0, brake: 1, steer: 0 }, 9);
    assert.ok(c.kmh < 8, `${c.spec.id} не затормозила: ${c.kmh}`);
  }
});
test('на льду тормозной путь длиннее', () => {
  const path = (mu) => { const c = mk(2); c.vx = 20; c.gear = 5; const z = c.z; let t = 0; while (c.vx > 0.5 && t++ < 9000) c.drive({ gas: 0, brake: 1, steer: 0 }, env(mu), DT); return Math.abs(c.z - z); };
  assert.ok(path(0.2) > path(0.8) * 2.5);
});
test('поворот направо уводит вправо и машина не крутится на асфальте', () => {
  const c = mk(0); c.vx = 15; c.gear = 4;
  run(c, { gas: 0.3, brake: 0, steer: 1 }, 1.5);
  assert.ok(c.x > 0.5 && c.th > 0.05 && Math.abs(c.vy) < 4, `${c.x} ${c.th} ${c.vy}`);
});
test('машина стоит на ручнике и ползёт без него', () => {
  const c = mk(2); c.hand = true; run(c, { gas: 0, brake: 0, steer: 0 }, 3); assert.ok(Math.abs(c.vx) < 0.05);
});
test('задний ход', () => { const c = mk(1); run(c, { gas: 0, brake: 1, steer: 0 }, 4); assert.ok(c.vx < -1, String(c.vx)); });
test('холодный запуск: долго, но заводится; мёртвый аккумулятор — нет', () => {
  const c = new Car(CARS[3], ['battery', 'misfire']); let t = 0;
  while (!c.starter(true, DT) && t < 20) t += DT;
  assert.ok(t > 1.5 && t < 9, String(t));
  const d = new Car(CARS[3]); d.battery = 0.1; for (let i = 0; i < 2000; i++) d.starter(true, DT); assert.ok(!d.running);
});
test('прогрев, печка и стёкла', () => {
  const c = mk(2); c.temp = -9; c.fan = 3; c.hand = true;
  for (let i = 0; i < 240 * 20; i++) { c.load = 0.4; c.systems({ temp: -10, storm: 0.5, inside: true }, 0.05); }
  assert.ok(c.temp > 75 && c.cabin > 14 && c.frost < 0.05 && c.fog < 0.1, JSON.stringify([c.temp, c.cabin, c.frost, c.fog]));
});
test('на 300 км уходит правдоподобное количество топлива', () => {
  const c = mk(0); c.fuel = 80; let t = 0;
  while (c.km < 300 && t++ < 400000) { c.drive({ gas: c.kmh < 75 ? 0.6 : 0, brake: 0, steer: 0 }, { mu: 0.6, drag: 0.012, slope: 0 }, DT); c.systems({ temp: -10, storm: 0.5, inside: true }, DT); }
  const used = 80 - c.fuel; console.log('расход', used.toFixed(1), 'время мин', (t * DT / 60).toFixed(1));
  assert.ok(used > 18 && used < 50, String(used));
});
test('данные машин целы: поломки известны, цена по карману', async () => {
  const { FAULTS, ITEMS } = await import('../src/data.js');
  for (const c of CARS) { assert.ok(c.pool.length >= c.n && c.pool.every((f) => FAULTS[f]), c.id); assert.ok(c.price < 3000 - 38); }
  assert.ok(ITEMS.belt && ITEMS.bulb);
});
test('озеро ниже площадки, а дорога рядом не провалилась', () => {
  assert.ok(R.ground(7800, 118) < R.elevation(7800) - 1); assert.equal(R.ground(7800, 0), R.elevation(7800));
});
