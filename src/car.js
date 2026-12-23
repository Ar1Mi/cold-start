// Физика и «здоровье» автомобиля. Без графики, чтобы гонять в тестах.
import { clamp, lerp, smooth, damp, approach } from './util.js';
import { SCALE } from './road.js';

const G = 9.81, WR = 0.31, FINAL = 3.6;
const GEARS = [-3.6, 0, 3.8, 2.2, 1.45, 1.08, 0.84]; // R N 1..5
const IDLE = 780;

export class Car {
  constructor(spec, faults = []) {
    this.spec = spec;
    this.faults = new Set(faults);
    Object.assign(this, {
      x: 0, z: 0, th: 0, vx: 0, vy: 0, r: 0, steer: 0, thr: 0, brk: 0, s: 0, d: 0,
      gear: 1, rpm: 0, auto: true, shiftT: 0, spin: 0, slide: 0, ax: 0, ay: 0, load: 0,
      ign: 0, crank: 0, cranking: false, need: 0, // ign: 0 выкл, 1 зажигание, 2 заведена
      fuel: 11, battery: faults.includes('battery') ? 0.62 : 0.95, temp: -9, cabin: -7, coolant: 1, oil: faults.includes('oil') ? 0.45 : 0.9,
      health: 1, fog: 0.15, frost: 0.85, beltBroken: false, bulbDead: false, odo: spec.km, km: 0,
      lights: 0, high: false, wiper: 0, turn: 0, fan: 0, heat: 1, radio: 0, dome: false, stopped: true, hazard: false, hand: true, bright: false, tune: false,
    });
  }
  get kmh() { return Math.abs(this.vx) * 3.6; }
  get running() { return this.ign === 2; }
  /** Напряжение есть — работают лампы и вентилятор */
  get power() { return this.battery > 0.06; }

  drive(inp, env, dt) {
    const S = this.spec, L = 2.76, a = 1.32, b = L - a, m = S.mass;
    const v = Math.abs(this.vx);
    // --- педали с клавиатуры: плавное нажатие
    let gas = inp.gas, brake = inp.brake;
    if (this.auto) {
      if (this.gear === 0) [gas, brake] = [brake, gas];
      // задний ход только после повторного нажатия, а не в конце торможения
      if (v > 1) this.stopped = false; else if (!inp.gas && !inp.brake) this.stopped = true;
      if (v < 0.6 && this.running && this.stopped) {
        if (inp.brake && !inp.gas) { this.gear = 0; gas = 1; brake = 0; }
      }
      if (v < 0.6 && this.running && inp.gas && !inp.brake && this.gear < 2) { this.gear = 2; gas = 1; brake = 0; }
    }
    this.thr = approach(this.thr, gas, dt * (gas > this.thr ? 1.5 : 4));
    this.brk = approach(this.brk, brake, dt * (brake > this.brk ? 2.2 : 6));
    // --- руль: ограничение по скорости и лёгкая помощь в заносе
    const lim = Math.min(0.58, 0.045 + 18 / Math.max(1, v * v));
    const beta = v > 4 ? Math.atan2(this.vy, v) : 0;
    const target = clamp(inp.steer * lim + clamp(beta, -0.35, 0.35) * 0.65, -0.58, 0.58);
    this.steer = approach(this.steer, target, dt * (Math.sign(target) !== Math.sign(this.steer) ? 1.5 : 0.7) * (0.3 + lim * 1.3));

    // --- двигатель
    const ratio = GEARS[this.gear] * FINAL;
    const wheelRpm = (this.vx / WR) * 9.549 * ratio;
    let drive = 0;
    if (this.running) {
      const wear = (0.55 + 0.45 * this.health) * (this.faults.has('misfire') ? 0.84 : 1) * (this.tune ? 1.12 : 1) * lerp(0.8, 1, smooth(-10, 50, this.temp));
      const n = this.rpm / S.redline;
      const curve = clamp(0.62 + 1.1 * n - 0.85 * n * n, 0, 1) * (n > 1 ? 0 : 1);
      const idle = IDLE + 420 * (1 - smooth(-10, 60, this.temp));
      if (this.gear === 1 || this.shiftT > 0) {
        this.rpm = damp(this.rpm, idle + this.thr * 4200, 4, dt);
      } else {
        const slipRpm = idle + this.thr * 1300;
        const want = Math.max(wheelRpm + this.spin * 2600, wheelRpm < slipRpm ? slipRpm : 0);
        this.rpm = damp(this.rpm, Math.min(want, S.redline * 1.03), 12, dt);
        const creep = v < 1.6 && this.thr < 0.05 && !this.hand && this.brk < 0.05 && this.gear !== 1 ? 0.07 : 0;
        const braking = this.thr < 0.05 && wheelRpm > idle ? -0.13 * n : 0;
        drive = (S.torque * wear * (curve * Math.max(this.thr, creep) + braking) * ratio * 0.9) / WR;
      }
      this.load = damp(this.load, this.thr, 8, dt);
    } else {
      this.rpm = this.cranking ? damp(this.rpm, 190 * clamp(this.battery * 1.5), 8, dt) : damp(this.rpm, 0, 5, dt);
      this.load = 0;
      if (this.gear !== 1 && v > 0.3) drive = -Math.sign(this.vx) * 900;
    }
    if (this.shiftT > 0) this.shiftT -= dt;
    else if (this.auto && this.running && this.gear >= 2) {
      const real = wheelRpm;
      if (real > lerp(2300, S.redline * 0.86, this.thr) && this.gear < 6 && this.spin < 0.3) this.shift(1);
      else if (this.gear > 2 && real < lerp(1150, 2300, this.thr)) this.shift(-1);
    }

    // --- шины: велосипедная модель с кругом трения
    const mu = env.mu * (this.faults.has('tires') ? 0.76 : this.winter ? 1.18 : 1);
    const Ff = m * G * (b / L) - m * this.ax * 0.18, Fr = m * G * (a / L) + m * this.ax * 0.18;
    const dirX = Math.sign(this.vx) || 1;
    const maxR = mu * Fr, maxF = mu * Ff;
    let brakeF = this.brk * m * 5.2, brakeR = this.brk * m * 2.6 + (this.hand ? m * 3.4 : 0);
    const spinNow = Math.abs(drive) > maxR && drive * ratio > 0 ? clamp(Math.abs(drive) / maxR - 1, 0, 1) : 0;
    this.spin = damp(this.spin, spinNow, 6, dt);
    let fxR = clamp(drive - dirX * Math.min(brakeR, maxR * 0.96) * smooth(0, 0.4, v), -maxR, maxR);
    let fxF = -dirX * Math.min(brakeF, maxF * 0.96) * smooth(0, 0.4, v);
    const latR = Math.sqrt(1 - Math.min(0.86, Math.abs(fxR) / maxR) ** 2) * (this.hand && v > 3 ? 0.55 : 1);
    const latF = Math.sqrt(1 - Math.min(0.88, Math.abs(fxF) / maxF) ** 2);
    const vv = Math.max(v, 1.5);
    const aF = Math.atan2(this.vy + a * this.r, vv) - this.steer * dirX;
    const aR = Math.atan2(this.vy - b * this.r, vv);
    const tire = (al) => -Math.sin(1.45 * Math.atan(9 * al));
    const fyF = tire(aF) * maxF * latF, fyR = tire(aR) * maxR * latR;
    this.slide = clamp((Math.abs(aR) - 0.09) * 5) * smooth(2, 6, v);

    const air = 0.5 * 1.25 * 0.68 * this.vx * v, roll = m * G * (0.014 + env.drag) * smooth(0, 0.6, v) * dirX;
    let ax = (fxR + fxF * Math.cos(this.steer) - fyF * Math.sin(this.steer) - air - roll) / m - G * env.slope;
    const ay = (fyF * Math.cos(this.steer) + fyR) / m - G * (env.bank || 0);
    // стоим: ручник/тормоз/трение держат
    const hold = (this.hand ? 3.2 : 0) + this.brk * 7 + (env.drag + 0.014) * G;
    if (v < 0.35 && Math.abs(ax) < hold && Math.abs(drive) < hold * m) { this.vx = damp(this.vx, 0, 12, dt); ax = 0; }
    this.ax = damp(this.ax, ax, 10, dt); this.ay = damp(this.ay, ay, 10, dt);
    this.vx += (ax + this.vy * this.r) * dt;
    this.vy += (ay - this.vx * this.r) * dt;
    this.r += ((a * fyF * Math.cos(this.steer) - b * fyR) / (m * 1.75)) * dt;
    // на малой скорости — чистая кинематика, без дрожания
    const k = 1 - smooth(1.5, 4.5, v);
    if (k > 0) {
      this.r = lerp(this.r, (this.vx * Math.tan(this.steer)) / L, k);
      this.vy = lerp(this.vy, this.r * b, k * 0.5) * (v < 0.1 ? 0.8 : 1);
    }
    this.th += this.r * dt;
    this.x += (this.vx * Math.sin(this.th) + this.vy * Math.cos(this.th)) * dt;
    this.z += (-this.vx * Math.cos(this.th) + this.vy * Math.sin(this.th)) * dt;
    const km = (v * dt) / 1000;
    this.km += km * SCALE; this.odo += km * SCALE;
    this.kw = Math.max(0, (drive * this.vx) / 1000);
  }
  shift(n) {
    const g = clamp(this.gear + n, 0, 6);
    if (g === this.gear || (g === 0 && this.vx > 1.5)) return;
    this.gear = g; this.shiftT = 0.28;
  }

  /** Стартер. Возвращает 'start' в момент запуска. */
  starter(on, dt) {
    if (!on || this.running || this.battery < 0.12) { this.cranking = false; if (!on) this.crank = Math.max(0, this.crank - dt * 0.7); return null; }
    if (!this.cranking && !this.need) {
      const cold = 1 - smooth(-15, 45, this.temp);
      this.need = 0.55 + cold * 1.7 + (this.faults.has('misfire') ? 0.8 : 0) + (1 - this.health) * 1.5;
    }
    this.cranking = true; this.ign = 1;
    this.battery = Math.max(0, this.battery - dt * (this.faults.has('battery') ? 0.032 : 0.013));
    this.crank += dt * clamp(this.battery * 1.7, 0.25, 1);
    if (this.crank > this.need && this.fuel > 0 && this.health > 0.08) {
      this.ign = 2; this.cranking = false; this.crank = 0; this.need = 0; this.rpm = 1500;
      return 'start';
    }
    return null;
  }
  stall() { this.ign = 1; this.crank = 0; this.need = 0; this.thr = 0; }

  /** Температуры, жидкости, стёкла. Возвращает список событий. */
  systems(env, dt) {
    const ev = [], F = this.faults, run = this.running, out = env.temp;
    const storyKm = (Math.abs(this.vx) * dt * SCALE) / 1000;
    if (run) {
      const rate = (0.9 + 0.58 * (this.kw || 0)) * this.spec.thirst; // л/ч
      this.fuel = Math.max(0, this.fuel - (rate * SCALE * dt) / 3600);
      if (this.fuel <= 0) { this.stall(); ev.push('nofuel'); }
      if (F.has('coolant')) this.coolant = Math.max(0, this.coolant - storyKm / 210 - dt / 5000);
      if (F.has('oil')) this.oil = Math.max(0, this.oil - storyKm / 520);
      const hot = this.coolant < 0.3 ? lerp(135, 92, this.coolant / 0.3) : F.has('thermostat') ? 56 : 90;
      this.temp += (hot - this.temp) * dt * (0.011 + 0.012 * this.load + (this.coolant < 0.3 ? 0.01 : 0));
      if (this.temp > 117) { this.health = Math.max(0.05, this.health - dt * 0.012); if (!this._hot) { this._hot = true; ev.push('overheat'); } }
      else if (this.temp < 105) this._hot = false;
      if (this.temp > 128) { this.stall(); this.health = Math.max(0.05, this.health - 0.1); ev.push('boil'); }
      if (this.oil < 0.12) this.health = Math.max(0.05, this.health - dt * 0.004);
    } else this.temp += (out - this.temp) * dt * 0.0035;

    const use = (this.lights === 2 ? 0.5 : this.lights ? 0.15 : 0) + this.fan * 0.14 + (this.radio ? 0.08 : 0) + (this.wiper ? 0.12 : 0) + (this.dome ? 0.04 : 0) + (run ? 0.25 : this.ign ? 0.08 : 0);
    const charging = run && !this.beltBroken;
    const cap = F.has('battery') ? 0.62 : 1;
    this.battery = clamp(this.battery + dt * (charging ? 0.0035 : -use * 0.0034 / cap), 0, cap);
    if (run && this.beltBroken && this.battery < 0.05) { this.stall(); ev.push('dead'); }

    // печка греет только горячим двигателем и крутящимся вентилятором
    const heat = this.power ? this.fan / 3 * this.heat * smooth(15, 75, this.temp) : 0;
    const moving = smooth(0, 25, Math.abs(this.vx));
    this.cabin += ((out + (env.sun || 0) * 3) - this.cabin) * dt * (0.0035 + 0.003 * moving) + (27 - this.cabin) * heat * dt * 0.022;
    const air = this.power && this.ign ? this.fan / 3 : 0;
    const warm = smooth(-2, 14, this.cabin);
    this.fog = clamp(this.fog + dt * ((env.inside ? 0.011 : 0.001) * (1 - warm * 0.55) - air * (0.012 + 0.05 * warm + 0.05 * heat)));
    this.frost = clamp(this.frost + dt * (0.0015 * (1 + env.storm) * (heat > 0.1 ? 0 : 1) - heat * 0.034 - warm * 0.004 + (this.cabin < 2 && out < -3 ? 0.0012 : 0)));
    return ev;
  }

  save() {
    const o = {};
    for (const [k, v] of Object.entries(this)) if (['number', 'boolean'].includes(typeof v)) o[k] = v;
    return { ...o, faults: [...this.faults], id: this.spec.id };
  }
  load_(o) { const { faults, id, ...rest } = o; Object.assign(this, rest, { vx: 0, vy: 0, r: 0, cranking: false }); this.faults = new Set(faults); return this; }
}
