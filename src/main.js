import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, smooth, clock } from './util.js';
import * as R from './road.js';
import { World, canvasTex } from './world.js';
import { buildBody, buildCabin, EYE } from './carmodel.js';
import { Car } from './car.js';
import { Sound, STATIONS } from './audio.js';
import { CARS, FAULTS, ITEMS, SMS, THOUGHTS, NEWS, BUDGET, TICKET } from './data.js';
import * as ui from './ui.js';

const SAVE = 'cold-start-save-1', PREF = 'cold-start-prefs';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } } };
const prefs = { quality: 'high', ...store.get(PREF) };
const low = prefs.quality === 'low';

// ---------------------------------------------------------------- рендер
const canvas = document.getElementById('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch (e) {
  document.getElementById('fade').classList.add('off'); document.getElementById('ui').textContent = 'Браузер не смог включить WebGL 2. Попробуй свежий Chrome, Edge, Firefox или Safari.'; throw e;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(64, 1, 0.045, 3000), mirCam = new THREE.PerspectiveCamera(17, 512 / 144, 0.2, 3000);
const pm = new THREE.PMREMGenerator(renderer), envTex = (() => { // отражения: пасмурное небо над снегом
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying float y; void main(){ y=normalize(position).y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float y; void main(){ vec3 c=y>0.?mix(vec3(.95,.93,.95),vec3(.42,.52,.68),smoothstep(0.,.7,y)):mix(vec3(.34,.35,.38),vec3(.5,.53,.58),smoothstep(0.,-.6,y)); gl_FragColor=vec4(c,1.); }' }))); return pm.fromScene(s, 0.02).texture; })();
const world = new World(scene, prefs.quality), snd = new Sound();
const comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: low ? 0 : 4 }));
comp.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.65, 0.88); if (!low) comp.addPass(bloom); comp.addPass(new OutputPass());
const film = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, asp: { value: 1.7 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D tDiffuse; uniform float t,asp; float h(vec2 p){ p=fract(p*vec2(443.89,397.29)); p+=dot(p,p.yx+19.19); return fract(p.x*p.y); } void main(){ vec3 c=texture2D(tDiffuse,v).rgb; vec2 q=(v-.5)*vec2(min(asp,1.8)/1.6,1.); c*=1.-smoothstep(.35,1.05,length(q))*.42; c+=(h(v*vec2(1.,1.3)+fract(t))-.5)*.032; gl_FragColor=vec4(c,1.); }' }); film.renderToScreen = true; comp.addPass(film);
function resize() { const w = innerWidth || 1, h = innerHeight || 1, pr = Math.min(devicePixelRatio, low ? 1 : 1.5); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); comp.setPixelRatio(pr); comp.setSize(w, h); cam.aspect = w / h; cam.fov = w / h < 1.4 ? 72 : 62; cam.updateProjectionMatrix(); film.uniforms.asp.value = w / h; }
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- машина в сцене
const carG = new THREE.Group(); scene.add(carG);
const cookie = canvasTex(256, 256, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); const s = (x, y, rx, ry, a) => { g.save(); g.translate(x, y); g.scale(rx, ry); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(0.5, `rgba(255,255,255,${a * 0.42})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore(); }; s(128, 142, 126, 46, 0.55); s(100, 136, 62, 26, 0.9); s(156, 136, 62, 26, 0.9); s(128, 175, 118, 60, 0.3); });
const spot = new THREE.SpotLight(0xffdca8, 0, 170, 0.72, 0.5, 1.12); spot.map = cookie; spot.castShadow = true; spot.shadow.mapSize.set(low ? 512 : 1024, low ? 512 : 1024); spot.shadow.camera.near = 0.8; spot.shadow.bias = -0.002; spot.position.set(0, 0.78, -2.45); spot.target.position.set(0, 0.1, -22); carG.add(spot, spot.target);
const rearL = new THREE.PointLight(0xff2010, 0, 9, 1.6); rearL.position.set(0, 0.8, 2.9); carG.add(rearL);
const onc = new THREE.SpotLight(0xffe6c0, 0, 90, 0.6, 0.8, 1.15); scene.add(onc, onc.target);
let body, cabin;
function mountCar(spec) {
  if (body) carG.remove(body); if (cabin) { carG.remove(cabin.g); cabin.dispose(); }
  body = buildBody(spec); cabin = buildCabin(spec); carG.add(body, cabin.g);
  carG.traverse((o) => { if (o.material?.isMeshStandardMaterial && (o.material.metalness > 0.2 || o.material.roughness < 0.3)) { o.material.envMap = envTex; o.material.envMapIntensity = 0.3; envMats.add(o.material); } });
}
const envMats = new Set();
function shots() { // фото для сайта — рендер тех же моделей
  const out = {}, sc = new THREE.Scene(), c = new THREE.PerspectiveCamera(30, 1.6, 0.1, 60), r2 = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r2.setSize(640, 400); r2.toneMapping = THREE.ACESFilmicToneMapping; r2.toneMappingExposure = 0.95; r2.shadowMap.enabled = true;
  const p2 = new THREE.PMREMGenerator(r2); sc.environment = p2.fromScene(new RoomEnvironment(), 0.04).texture; sc.environmentIntensity = 0.55; sc.background = new THREE.Color(0xaeb7bf); sc.fog = new THREE.Fog(0xaeb7bf, 14, 40); const l = new THREE.DirectionalLight(0xfff0dc, 2); l.position.set(4, 7, -5); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.left = l.shadow.camera.bottom = -4; l.shadow.camera.right = l.shadow.camera.top = 4; const gr = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xc9d1d8 })); gr.receiveShadow = true;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 5, 1), new THREE.MeshLambertMaterial({ color: 0x7d6a5c })); wall.position.set(0, 2.5, 8); sc.add(l, gr, wall);
  CARS.forEach((s, i) => { const b = buildBody(s); sc.add(b); c.position.set(i % 2 ? 3.7 : -3.7, 1.5, -5.9); c.lookAt(0, 0.62, 0); r2.render(sc, c); out[s.id] = r2.domElement.toDataURL('image/jpeg', 0.84); sc.remove(b); }); p2.dispose(); r2.dispose(); r2.forceContextLoss(); return out;
}

// ---------------------------------------------------------------- состояние
const G = { mode: 'title', phase: 'story', money: BUDGET, hour: 15.55, car: null, spec: CARS[0], inv: {}, msgs: [], sent: {}, found: [], start: 0, stat: { stops: 0, stalls: 0, bumps: 0 }, job: null, paused: false, surf: { snow: 0, off: false } };
const look = { yaw: 0, pitch: -0.07 }, me = { x: 0, z: 0, s: 0, yaw: 0, pitch: 0, bob: 0, v: 0 }, keys = {}, camVel = new THREE.Vector3(), prevCam = new THREE.Vector3(), head = { x: 0, y: 0, z: 0 };
let blinkT = 0, blinkOn = false, horn = false, scraping = false, starterHold = 0, stuckT = 0, lastV = 0, weatherT = 0, target = { snow: 0.25, storm: 0, clear: 0, cover: 0.2 };
const prog = () => clamp((G.car.s - R.START_S) / (R.HOME_S - R.START_S));
const place = (c, s, d, turn = 0) => { const p = R.at(s, d); Object.assign(c, { x: p.x, z: p.z, th: p.h + turn, s, d, vx: 0, vy: 0, r: 0 }); };
const local = (x, z) => { const c = G.car; return { x: c.x + x * Math.cos(c.th) - z * Math.sin(c.th), z: c.z + x * Math.sin(c.th) + z * Math.cos(c.th) }; };
function save() { if (!G.car || !['drive', 'walk'].includes(G.mode)) return; store.set(SAVE, { car: G.car.save(), money: G.money, hour: G.hour, inv: G.inv, msgs: G.msgs, sent: G.sent, phase: G.phase, start: G.start, stat: G.stat, job: G.job, weather: world.weather }); }
setInterval(save, 8000); addEventListener('pagehide', save);

// ---------------------------------------------------------------- трафик
const traffic = [];
function bake(spec, parked) { const b = buildBody(spec); if (parked) { const m = new THREE.MeshLambertMaterial({ color: 0xc8d1da }), S = (w, h, d, y, z) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(0, y, z); b.add(q); }; S(1.3, 0.12, 1.5, 1.47, 0.35); S(1.4, 0.1, 1.05, 0.96, -1.5); S(1.36, 0.03, 0.8, 1.2, -0.66); b.children.at(-1).rotation.x = 0.6; } const by = new Map(), g = new THREE.Group(); b.updateMatrixWorld(true); b.traverse((o) => { if (!o.isMesh || Array.isArray(o.material)) return; const q = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(q); }); for (const [m, l] of by) g.add(new THREE.Mesh(mergeGeometries(l), m)); if (!parked) { b.lampM.emissiveIntensity = 7; b.rearM.emissiveIntensity = 1.4; } return g; }
function makeTraffic() {
  const cols = [0x6b6f72, 0x3a4a3c, 0x7b2c26, 0xc7c9c9];
  for (let i = 0; i < 4; i++) { const g = bake({ ...CARS[[2, 3, 1, 0][i]], color: cols[i] }); for (const x of [-0.6, 0.6]) { const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: world.glow, color: 0xffe2b0, blending: THREE.AdditiveBlending, depthWrite: false })); f.position.set(x, 0.66, -2.45); f.scale.setScalar(1.5); g.add(f); const r = new THREE.Sprite(new THREE.SpriteMaterial({ map: world.glow, color: 0xff2008, blending: THREE.AdditiveBlending, depthWrite: false })); r.position.set(x, 0.74, 2.5); r.scale.setScalar(0.7); g.add(r); } g.visible = false; scene.add(g); traffic.push({ g, s: 0, dir: i === 3 ? 1 : -1, v: 0, on: false, wait: 8 + i * 14, d: 0 }); }
}
function updateTraffic(dt) {
  const c = G.car, st = world.weather.storm; let glare = 0; onc.intensity = 0;
  for (const t of traffic) {
    if (!t.on) { t.g.visible = false; if (G.mode === 'title' || G.mode === 'inspect') continue; t.wait -= dt; if (t.wait > 0) continue; const s = c.s + (t.dir > 0 ? (c.vx > 12 ? 420 : -300) : 620); if (s < 650 || s > R.LENGTH - 600) { t.wait = 6; continue; } t.on = true; t.s = s; t.v = t.dir > 0 ? 13 + Math.random() * 3 : 17 + Math.random() * 6; t.max = t.v; }
    const lane = t.dir * 1.85, dx = (c.s - t.s) * t.dir, same = Math.abs(c.d - lane) < 1.9; let want = t.max * (1 - st * 0.35); if (dx > 0 && dx < 55 && same) want = dx < 11 ? 0 : Math.min(want, (dx - 10) * 0.45 + Math.max(0, c.vx * t.dir) * 0.5);
    t.v = damp(t.v, want, want < t.v ? 2.2 : 0.5, dt); t.s += t.v * t.dir * dt; t.d = damp(t.d || lane, lane, 1, dt); if (Math.abs(t.s - c.s) > 760 || t.s < 560 || t.s > R.LENGTH - 520) { t.on = false; t.wait = (t.dir > 0 ? 50 : 14) + Math.random() * (26 + st * 60); continue; }
    const p = R.at(t.s, t.d); t.g.visible = true; t.g.position.set(p.x, R.elevation(t.s) + 0.02, p.z); t.g.rotation.y = -p.h + (t.dir < 0 ? Math.PI : 0);
    if (t.dir < 0 && t.s > c.s) { const q = t.s - c.s; glare += clamp(1 - q / 170) ** 2; if (q < 150 && !onc.intensity) { onc.position.copy(t.g.position).y += 0.8; const a = R.at(t.s - 20, t.d); onc.target.position.set(a.x, R.elevation(t.s - 20), a.z); onc.intensity = 26 * world.night; } }
    if (G.mode === 'drive' || G.mode === 'walk') { const l = Math.abs(t.s - c.s), w = Math.abs(t.d - c.d); if (l < 4.5 && w < 1.65 && !t.hitT) { t.hitT = 3; const dv = Math.abs(c.vx - t.v * t.dir); c.vx = lerp(c.vx, t.v * t.dir, 0.75); c.r += (Math.random() - 0.5) * 1.2; t.v *= 0.3; bump(dv); ui.say('Чёрт… Только не это. Вроде едет.', null, 4); } } if (t.hitT) t.hitT = Math.max(0, t.hitT - dt);
  }
  return Math.min(1.2, glare);
}
function bump(v) { if (v < 1) return; snd.one('thud'); head.y -= Math.min(0.1, v * 0.012); if (v > 3) { G.car.health = Math.max(0.1, G.car.health - (v - 3) * 0.016); G.stat.bumps++; } }

// ---------------------------------------------------------------- действия в салоне
const actions = {
  lights: (d) => { const c = G.car; c.lights = (c.lights + d + 3) % 3; snd.one('click'); }, high: () => { G.car.high = !G.car.high; snd.one('click'); }, wiper: (d) => { G.car.wiper = (G.car.wiper + d + 4) % 4; snd.one('click'); },
  fan: (d) => { G.car.fan = (G.car.fan + d + 4) % 4; snd.one('click'); }, heat: (d) => { const c = G.car; c.heat = d > 0 ? (c.heat >= 1 ? 0 : c.heat + 0.25) : c.heat <= 0 ? 1 : c.heat - 0.25; snd.one('tick'); }, turn: (d) => { G.car.turn = G.car.turn === d ? 0 : d; G.turned = false; snd.one('click'); }, hazard: () => { G.car.hazard = !G.car.hazard; snd.one('click'); },
  radio: () => { const c = G.car; c.radio = c.radio ? 0 : c.lastSt || 1; snd.one('click'); }, station: (d) => { const c = G.car; c.radio = ((c.radio - 1 + d + 3) % 3) + 1; c.lastSt = c.radio; snd.one('click'); ui.say(STATIONS[c.radio].title, null, 2.2); }, tape: () => { const c = G.car; c.radio = c.radio === 4 ? 0 : 4; if (c.radio) c.lastSt = 1; snd.one('click'); if (c.radio) ui.say('Кассета без подписи. Прошлый хозяин её забыл. Или оставил.', null, 4); },
  vol: (d) => { snd.music = clamp(snd.music + d * 0.12, 0, 1); ui.say(`Громкость ${Math.round(snd.music * 10)}`, null, 1); }, dome: () => { G.car.dome = !G.car.dome; snd.one('click'); }, hand: () => { G.car.hand = !G.car.hand; snd.one('door'); }, gear: () => { G.car.auto = !G.car.auto; ui.say(G.car.auto ? 'Передачи переключаются сами' : 'Ручная коробка: X вверх, Z вниз', null, 3); }, key: () => key(), phone: () => openPhone(), tree: () => { cabin.sw[2] += 5; }, lighter: () => { snd.one('click'); ui.say('Прикуриватель. Не курю, но приятно щёлкает.', null, 3); },
};
const NAMES = { lights: () => 'Свет: ' + ['выключен', 'габариты', 'ближний'][G.car.lights], fan: () => `Печка: ${G.car.fan ? 'скорость ' + G.car.fan : 'выключена'}`, heat: () => `Температура: ${Math.round(G.car.heat * 100)}%`, radio: () => 'Магнитола', station: () => 'Волна', vol: () => 'Громкость', tape: () => 'Кассета', dome: () => 'Свет в салоне', hazard: () => 'Аварийка', key: () => (G.car.running ? 'Заглушить' : 'Ключ: держать I — стартер'), hand: () => (G.car.hand ? 'Отпустить ручник' : 'Затянуть ручник'), gear: () => 'Коробка: ' + (G.car.auto ? 'автоматически' : 'вручную'), phone: () => 'Телефон', tree: () => 'Ёлочка «Ваниль»', lighter: () => 'Прикуриватель' };
function key() { const c = G.car; if (c.running) { c.stall(); c.ign = 0; } else c.ign = c.ign ? 0 : 1; snd.one('click'); }

// ---------------------------------------------------------------- ввод
let mouse = { x: 0, y: 0, down: false, moved: 0 }, hover = null; const ray = new THREE.Raycaster();
const locked = () => document.pointerLockElement === canvas, live = () => ['drive', 'walk', 'inspect'].includes(G.mode) && !ui.isOpen();
canvas.addEventListener('mousedown', (e) => { mouse.down = true; mouse.moved = 0; if (!live()) return; if (!locked()) canvas.requestPointerLock?.()?.catch?.(() => {}); mouse.btn = e.button; if (locked()) press(e.button === 2 ? -1 : 1); });
addEventListener('mouseup', (e) => { if (mouse.down && !locked() && mouse.moved < 5 && live()) press(e.button === 2 ? -1 : 1); mouse.down = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => { mouse.x = (e.clientX / innerWidth) * 2 - 1; mouse.y = 1 - (e.clientY / innerHeight) * 2; if (!live() || !(locked() || mouse.down)) return; mouse.moved += Math.abs(e.movementX) + Math.abs(e.movementY); const k = 0.0019, L = G.mode === 'drive' ? look : me; L.yaw += e.movementX * k; L.pitch = clamp(L.pitch - e.movementY * k, -1.2, 1.1); if (G.mode === 'drive') L.yaw = clamp(L.yaw, -2.5, 2.5); });
canvas.addEventListener('wheel', (e) => { if (live() && G.mode === 'drive' && hover) actions[hover]?.(e.deltaY < 0 ? 1 : -1); }, { passive: true });
document.addEventListener('pointerlockchange', () => { document.getElementById('dot').classList.toggle('free', !locked()); if (!locked() && live() && !busy) pause(); });
function press(d) { if (G.mode === 'drive') { if (hover) actions[hover](d); } else if (point) interact(); }
const TAP = { KeyL: ['lights', 1], KeyK: ['high'], KeyV: ['wiper', 1], KeyG: ['fan', 1], KeyT: ['heat', 1], KeyQ: ['turn', -1], KeyE: ['turn', 1], KeyO: ['radio'], KeyP: ['station', 1], KeyN: ['gear'], KeyM: ['phone'], Space: ['hand'] };
addEventListener('keydown', (e) => {
  if (!live()) return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code) || (keys.KeyW && e.ctrlKey)) e.preventDefault(); if (e.repeat) return; keys[e.code] = true;
  if (e.code === 'Escape') return pause();
  if (G.mode === 'drive') { if (e.code === 'KeyI') { starterHold = 0; if (G.car.running) { key(); starterHold = -99; } else if (!G.car.ign) { G.car.ign = 1; snd.one('click'); } } else if (e.code === 'KeyF') exitCar(); else if (e.code === 'KeyX') G.car.shift(1); else if (e.code === 'KeyZ') G.car.shift(-1); else if (e.code === 'KeyH') horn = true; else if (TAP[e.code]) actions[TAP[e.code][0]](TAP[e.code][1] ?? 1); } else { if (e.code === 'KeyF' || e.code === 'KeyE') interact(); if (e.code === 'KeyM' && G.mode === 'walk') openPhone(); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'KeyH') horn = false; });
const release = () => { for (const k in keys) keys[k] = false; horn = false; }; addEventListener('blur', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) { release(); save(); snd.c?.suspend(); } else snd.c?.resume(); });
async function dialog(o) { release(); document.exitPointerLock?.(); return ui.menu({ cash: G.money, ...o }); }

async function pause() {
  if (G.paused) return;
  release(); document.exitPointerLock?.(); G.paused = true; save();
  for (;;) { const v = await ui.menu({ title: 'Пауза', options: [['Управление', 'help'], ['Общая громкость', 'vol', `${Math.round(snd.vol * 100)}%`], [`Графика: ${low ? 'быстрая' : 'красивая'}`, 'q', 'перезагрузит страницу'], ['Сохранить и выйти в меню', 'quit'], ['Вернуться', 'go', 'Esc']] }); if (v === 'help') await ui.help(); else if (v === 'vol') snd.vol = snd.vol >= 1 ? 0 : Math.min(1, snd.vol + 0.2); else if (v === 'q') toggleQ(); else if (v === 'quit') { location.reload(); return; } else break; }
  G.paused = false;
}
function toggleQ() { prefs.quality = low ? 'high' : 'low'; store.set(PREF, prefs); location.reload(); }

// ---------------------------------------------------------------- выход, прогулка, точки взаимодействия
function exitCar() { const c = G.car; if (c.kmh > 2) return ui.say('Сначала остановиться.', null, 2); c.hand = true; const p = local(-1.55, -0.1); Object.assign(me, { x: p.x, z: p.z, s: c.s, yaw: c.th + 0.5, pitch: -0.1 }); G.mode = 'walk'; G.stat.stops++; snd.one('door'); }
function enterCar() { G.mode = 'drive'; look.yaw = 0; look.pitch = -0.07; snd.one('door'); if (!G.sent.tip) { G.sent.tip = 1; ui.say('Держать I — стартер. Стёкла замёрзли: печка на полную (G) или скребок снаружи. Потом свет (L) и ручник (Пробел).', null, 11); } }
let point = null, busy = false; const seller = person(0x2e3b2f); seller.visible = false; scene.add(seller);
function person(col) { const g = new THREE.Group(), m = (c) => new THREE.MeshLambertMaterial({ color: c }), a = (geo, c, x, y, z) => { const q = new THREE.Mesh(geo, m(c)); q.position.set(x, y, z); q.castShadow = true; g.add(q); return q; }; a(new THREE.CapsuleGeometry(0.23, 0.5, 6, 14).scale(1.08, 1, 0.75), col, 0, 1.18, 0); for (const s of [-1, 1]) { a(new THREE.CapsuleGeometry(0.085, 0.62, 4, 10), 0x1c2026, s * 0.11, 0.45, 0); a(new THREE.CapsuleGeometry(0.07, 0.42, 4, 10), col, s * 0.29, 1.16, 0.06).rotation.set(-0.35, 0, s * 0.12); a(new THREE.BoxGeometry(0.11, 0.08, 0.26), 0x111111, s * 0.11, 0.05, 0.04); } a(new THREE.SphereGeometry(0.115, 18, 14).scale(0.92, 1.12, 1), 0xb98a6e, 0, 1.66, 0); a(new THREE.SphereGeometry(0.128, 18, 12, 0, 7, 0, 1.6), 0x232a38, 0, 1.71, -0.012); a(new THREE.SphereGeometry(0.02, 8, 8), 0xa87a5e, 0, 1.655, 0.115); for (const s of [-1, 1]) a(new THREE.SphereGeometry(0.0125, 8, 8), 0x14100e, s * 0.042, 1.685, 0.103); a(new THREE.TorusGeometry(0.1, 0.045, 8, 18).rotateX(Math.PI / 2), 0x6d2b24, 0, 1.52, 0); return g; }
function points() {
  const c = G.car, L = [], add = (x, z, r, text, fn) => L.push({ ...local(x, z), r, text, fn }), poi = R.POIS.find((p) => Math.abs(p.s - me.s) < 60);
  if (G.mode === 'inspect') {
    const chk = (spot, x, z, t, idle) => { if (!G.checked.has(spot)) add(x, z, 1.25, t, () => inspect(spot, idle)); };
    chk('hood', 0.35, -2.75, 'Открыть капот', 'Под капотом чисто. Подозрительно чисто, но ничего не течёт.'); chk('lights', -1.15, -1.9, 'Проверить фары и дворники', 'Фары светят ровно, щётки мягкие.'); chk('wheel', 1.3, -1.35, 'Осмотреть шины', 'Липучка, протектор ещё живой. Хорошо.'); chk('body', 1.3, 0.9, 'Простучать пороги', 'Металл звенит. Не гнилая.'); chk('engine', -1.3, 0, 'Завести и послушать', 'Схватила сразу, держит ровно.');
    L.push({ x: seller.position.x, z: seller.position.z, r: 1.7, text: `Говорить: ${G.spec.seller}`, fn: talk }); return L;
  }
  add(-1.25, 0, 1.0, 'Сесть в машину', enterCar); if (c.frost > 0.04 || c.dirty > 0.2) for (const x of [-1.15, 1.15]) add(x, -1.0, 0.85, 'Скрести стекло (держать)', null); add(0, -2.75, 1.1, 'Открыть капот', hoodMenu);
  if (poi?.kind === 'fuel') { const near = Math.hypot(c.s - poi.s, c.d - 17) < 13; for (const z of [-1.8, 1.8]) for (const d of [15.7, 18.3]) { const p = R.at(poi.s - z, d); L.push({ ...p, r: 1.4, text: near ? 'Заправить' : 'Машину нужно подогнать к колонке', fn: near ? fuelMenu : () => {} }); } }
  if (poi && (poi.kind === 'fuel' || poi.kind === 'cafe')) L.push({ ...R.at(poi.s, 30.8), r: 2.4, text: poi.kind === 'fuel' ? 'Зайти в магазин' : 'Зайти в кафе', fn: () => shop(poi) }); if (poi?.kind === 'rest') L.push({ ...R.at(poi.s, 17.3), r: 1.7, text: 'Посидеть', fn: rest }); if (poi?.kind === 'home') L.push({ ...R.at(poi.s, 27.4), r: 5, text: G.phase === 'story' ? '' : 'Гараж', fn: G.phase === 'story' ? null : garage });
  return L.filter((p) => p.text);
}
async function interact() { if (!point?.fn || busy) return; busy = true; try { await point.fn(); } finally { busy = false; save(); } }
function inspect(spot, idle) { G.checked.add(spot); snd.one(spot === 'hood' ? 'door' : 'click'); const f = [...G.car.faults].filter((k) => FAULTS[k].spot === spot); G.found.push(...f); if (spot === 'engine') { snd.one('snap'); G.demo = 7; } ui.say(f.length ? f.map((k) => FAULTS[k].say).join(' ') : idle, null, 6); }
async function talk() {
  release(); document.exitPointerLock?.(); const p = await ui.haggle(G.spec, G.deal, G.found, G.money); if (p == null) return ui.say('Смотри, смотри. Я пока покурю.', G.spec.seller, 3);
  G.money -= p; snd.one('coin'); await ui.menu({ title: 'Ключи твои', text: `Деньги пересчитаны на капоте, договор подписан замёрзшей ручкой. ${G.spec.seller} гладит крышу, как будто прощается.\n\n«Она с характером, но не подведёт. В баке литров десять, до заправки хватит. И не гони, вечером метель».`, options: [['Взять ключи', 1]], cash: G.money });
  G.demo = 0; G.car.stall(); G.car.ign = 0; G.car.hand = true; G.mode = 'walk'; G.start = G.hour; G.msgs = []; G.sent = {}; ui.say('Триста километров. Дверь слева, садись.', null, 5); save();
}
const pay = (n) => { if (G.money < n) { ui.say('Не хватает денег.', null, 2.5); return false; } G.money -= n; snd.one('coin'); return true; };
const APPLY = { antifreeze: [() => G.car.coolant < 0.95, () => { G.car.coolant = 1; }, 'Антифриз до метки'], oil: [() => G.car.oil < 0.85, () => { G.car.oil = Math.min(1, G.car.oil + 0.5); }, 'Масло долито'], bulb: [() => G.car.faults.has('bulb') || G.car.bulbDead, () => { G.car.faults.delete('bulb'); G.car.bulbDead = false; }, 'Левая фара снова живая'], belt: [() => G.car.faults.has('belt') || G.car.beltBroken, () => { G.car.faults.delete('belt'); G.car.beltBroken = false; }, 'Ремень натянут, пальцы не чувствую'], wipers: [() => G.car.faults.has('wipers'), () => G.car.faults.delete('wipers'), 'Новые щётки стоят'], plugs: [() => G.car.faults.has('misfire'), () => G.car.faults.delete('misfire'), 'Свечи новые, должна перестать троить'] };
async function hoodMenu() {
  const c = G.car; snd.one('door');
  for (;;) {
    const lvl = (v) => (v > 0.7 ? 'норма' : v > 0.3 ? 'ниже середины' : v > 0.12 ? 'минимум' : 'почти пусто'), ops = Object.keys(APPLY).filter((k) => G.inv[k] > 0).map((k) => [`Поставить: ${ITEMS[k].name}`, k, `есть ${G.inv[k]}`, !APPLY[k][0]()]);
    if (c.coolant < 0.6) ops.push(['Набить бачок снегом', 'snow', c.temp > 100 ? 'слишком горячо' : 'бесплатно, 15 мин', c.temp > 100]); if (c.health < 0.45) ops.push(['Подкрутить, что получится', 'fix', '1 час']); ops.push(['Закрыть капот', null]);
    const v = await dialog({ title: 'Под капотом', text: `Масло: ${lvl(c.oil)}\nАнтифриз: ${lvl(c.coolant)}\nРемень: ${c.beltBroken ? 'порван' : c.faults.has('belt') ? 'в трещинах' : 'целый'}\nАккумулятор: ${c.battery > 0.6 ? 'бодрый' : c.battery > 0.25 ? 'подсел' : 'почти мёртвый'}\nОбщее состояние: ${c.health > 0.8 ? 'хорошее' : c.health > 0.45 ? 'побитое' : 'держится на честном слове'}`, options: ops });
    if (!v) break; if (v === 'snow') { c.coolant = Math.min(1, c.coolant + 0.45); G.hour += 0.25; } else if (v === 'fix') { c.health = 0.55; G.hour += 1; } else { APPLY[v][1](); G.inv[v]--; ui.say(APPLY[v][2], null, 3); } snd.one('click');
  } snd.one('door');
}
async function fuelMenu() { const c = G.car, P = 5.49, need = c.spec.tank - c.fuel; if (c.running) return ui.say('Сначала заглушить двигатель.', null, 2.5); const o = [10, 25].filter((l) => l < need).map((l) => [`${l} литров`, l, ui.money(l * P), G.money < l * P]); o.push(['Полный бак', need, ui.money(need * P), G.money < need * P || need < 0.5], ['Повесить пистолет', null]); const v = await dialog({ title: 'А95 по 5,49', text: `В баке примерно ${Math.round(c.fuel)} л из ${c.spec.tank}.`, options: o }); if (v && pay(v * P)) { c.fuel = Math.min(c.spec.tank, c.fuel + v); G.hour += 0.08; ui.say('Пахнет бензином и морозом.', null, 3); } }
async function shop(poi) {
  const cafe = poi.kind === 'cafe'; snd.one('door');
  for (;;) {
    const ops = cafe ? [['Борщ и чай', 'soup', ui.money(14)], ['Кофе с собой', 'coffee', ui.money(5)], ['Подремать за столиком', 'nap', '1 час']] : [...Object.entries(ITEMS).map(([k, i]) => [i.name, k, `${ui.money(i.price)}${G.inv[k] ? ' · есть ' + G.inv[k] : ''}`, G.money < i.price]), ['Кофе из автомата', 'coffee', ui.money(4)]];
    if (G.phase === 'free' && !G.job) ops.push(['Взять посылку', 'job', 'подработка']); if (G.job?.to === poi.id) ops.unshift(['Отдать посылку', 'give', '+' + ui.money(G.job.pay)]); ops.push(['Выйти', null]);
    const v = await dialog({ title: cafe ? 'У Марты' : 'Магазин НАФТА', text: cafe ? 'Три столика, гирлянда и телевизор без звука. Марта говорит, что после десяти трассу могут перекрыть.' : 'Лампы гудят, пахнет сосисками. Продавщица смотрит сериал и твою машину в окне.', options: ops }); if (!v) break;
    if (ITEMS[v]) { if (pay(ITEMS[v].price)) G.inv[v] = (G.inv[v] || 0) + 1; } else if (v === 'soup') { if (pay(14)) { G.hour += 0.4; ui.say('Горячо. Руки наконец оттаяли.', null, 4); } } else if (v === 'coffee') { if (pay(cafe ? 5 : 4)) ui.say('Плохой кофе. Самый вкусный за сегодня.', null, 4); } else if (v === 'nap') { G.hour += 1; ui.say('Марта накрыла тебя чьим-то пледом. Прошёл час.', null, 4); } else if (v === 'give') { G.money += G.job.pay; G.job = null; snd.one('coin'); ui.say('Довёз. Приятно, когда машина ещё и кормит.', null, 4); } else if (v === 'job') newJob(poi.id);
  } snd.one('door');
}
function newJob(from) { const a = R.POIS.filter((p) => p.id !== from && ['fuel', 'cafe'].includes(p.kind)), p = a[Math.floor(Math.random() * a.length)], km = Math.abs(p.s - R.POIS.find((q) => q.id === from).s) / 1000 * R.SCALE; G.job = { to: p.id, name: p.name, pay: Math.round((60 + km * 1.6) / 10) * 10 }; ui.say(`Коробка перевязана бечёвкой. Отвезти: ${p.name}. Платят ${ui.money(G.job.pay)}.`, null, 6); }
async function rest() { G.sent.lake = 1; ui.say(world.night > 0.6 ? 'Озеро не видно, только слышно, как трещит лёд. И двигатель остывает за спиной.' : 'Лёд до самого леса. Можно просто посидеть. Никто никуда не торопит.', null, 7); }
async function garage() {
  const c = G.car, up = [['winter', 'Новая зимняя резина', 420, () => { c.winter = true; c.faults.delete('tires'); }], ['bright', 'Яркие лампы', 60, () => { c.bright = true; }], ['tune', 'Настройка двигателя, +12%', 380, () => { c.tune = true; }]];
  for (;;) {
    const fix = [...c.faults].map((f) => [`Починить: ${FAULTS[f].name.toLowerCase()}`, 'f:' + f, ui.money(FAULTS[f].price), G.money < FAULTS[f].price]), ops = [...fix, ...up.filter((u) => !c[u[0]]).map((u) => [u[1], u[0], ui.money(u[2]), G.money < u[2]])]; const srv = Math.round((1 - c.health) * 400 + 60); if (c.health < 0.97 || c.oil < 0.8 || c.coolant < 0.8) ops.push(['Полное обслуживание', 'srv', ui.money(srv), G.money < srv]); if (!G.job) ops.push(['Взять посылку соседа', 'job', 'подработка']); ops.push(['Поспать до утра', 'sleep'], ['Выйти из гаража', null]);
    const v = await dialog({ title: 'Гараж', text: `${c.spec.make} ${c.spec.model}, ${Math.round(c.odo).toLocaleString('ru-RU')} км. Лампочка на проводе, радио на полке, чай в термосе.`, options: ops }); if (!v) break;
    if (v.startsWith('f:')) { const f = v.slice(2); if (pay(FAULTS[f].price)) { c.faults.delete(f); if (f === 'bulb') c.bulbDead = false; if (f === 'belt') c.beltBroken = false; if (f === 'coolant') c.coolant = 1; if (f === 'oil') c.oil = 1; if (f === 'battery') c.battery = 1; snd.one('click'); } } else if (v === 'srv') { if (pay(srv)) { c.health = c.oil = c.coolant = 1; c.battery = Math.max(c.battery, 0.6); c.beltBroken = c.bulbDead = false; c.faults.delete('belt'); c.faults.delete('bulb'); } } else if (v === 'job') newJob('home'); else if (v === 'sleep') { await ui.fade(true); G.hour = 24 * Math.ceil((G.hour - 8) / 24 + 0.001) + 8.6; c.temp = -8; c.cabin = -6; c.frost = 0.8; c.stall(); c.ign = 0; cabin.fillSnow(); pickWeather(); await ui.fade(false); ui.say('Утро. Минус двенадцать, и двор весь белый.', null, 4); } else { const u = up.find((q) => q[0] === v); if (pay(u[2])) u[3](); }
  }
}
async function openPhone() {
  if (busy) return; busy = true; const c = G.car, off = Math.abs(c.d) > R.HALF && R.flatness(c.s, c.d) < 0.4, o = [];
  if (c.kmh < 2) { if (off) o.push(['Вызвать трактор', 'tow', '60 тл · 40 мин'], ['Откопаться самому', 'dig', '1 ч 30 мин']); if (c.fuel < 1) o.push(['Поймать попутку с канистрой, 5 л', 'fuel', '40 мин']); if (c.battery < 0.25 && !c.running) o.push(['Попросить прикурить', 'jump', '30 мин']); }
  release(); document.exitPointerLock?.(); const v = await ui.phone({ hour: G.hour, temp: Math.round(outT()), signal: world.weather.storm > 0.6 ? '▂ слабый' : '▂▄▆ Vestra', s: c.s, msgs: G.msgs, goal: G.job ? `Посылка: ${G.job.name}, ${G.job.pay} тл` : G.phase === 'story' ? 'Доехать домой, Белая Гура' : 'Свободная езда' }, o);
  if (v === 'tow' && G.money < 60) ui.say('На трактор не хватает. Придётся копать.', null, 3);
  else if (v) { await ui.fade(true); if (v === 'tow') G.money -= 60; if (v === 'tow' || v === 'dig') { G.hour += v === 'tow' ? 0.66 : 1.5; place(c, c.s, 1.85, Math.cos(c.th - R.at(c.s).h) < 0 ? Math.PI : 0); c.hand = true; if (G.mode === 'walk') { const p = local(-1.55, 0); me.x = p.x; me.z = p.z; } } if (v === 'fuel') { c.fuel += 5; G.hour += 0.66; } if (v === 'jump') { c.battery = 0.45; G.hour += 0.5; } await ui.fade(false); ui.say({ tow: 'Дед на тракторе денег взял меньше, чем мог, и пожелал ни гвоздя.', dig: 'Лопатка, коврики под колёса и полтора часа злости. Стоим на дороге.', fuel: 'Мужик в тулупе отлил из канистры и даже слушать про деньги не стал.', jump: 'Дальнобойщик дал ток. «Не глуши, пока не прогреешь». Заводи.' }[v], null, 6); }
  busy = false; save();
}

// ---------------------------------------------------------------- погода и сюжет
const outT = () => lerp(-9, -17, world.night) - world.weather.clear * 3;
function pickWeather() { const a = [{ snow: 0.03, storm: 0, clear: 1, cover: 0.35 }, { snow: 0.3, storm: 0.08, clear: 0, cover: 0.5 }, { snow: 0.65, storm: 0.45, clear: 0, cover: 0.8 }, { snow: 0.14, storm: 0, clear: 0.6, cover: 0.4 }]; target = a[Math.floor(Math.random() * a.length)]; weatherT = 150 + Math.random() * 200; }
function updateWeather(dt) {
  const w = world.weather; if (G.phase === 'story' && G.car && G.mode !== 'title') { const p = prog(), st = smooth(0.34, 0.56, p) * (1 - smooth(0.8, 0.91, p)); target = { storm: st, snow: lerp(0.2 + 0.25 * smooth(0.1, 0.34, p), 1, st) * (1 - 0.94 * smooth(0.84, 0.94, p)), clear: smooth(0.86, 0.96, p), cover: lerp(0.12, 0.95, smooth(0.12, 0.58, p)) - 0.25 * smooth(0.88, 1, p) }; } else { weatherT -= dt; if (weatherT < 0 && G.phase === 'free') pickWeather(); }
  for (const k of ['snow', 'storm', 'clear', 'cover']) w[k] = damp(w[k], target[k], 0.12, dt); w.wind = 1.2 + w.storm * 10 + 0.8 * Math.sin(world.time * 0.3);
}
function sms(who, t) { G.msgs.push([who, t]); snd.one('sms'); ui.say(t, who, 6); }
function story(dt) {
  const c = G.car, p = prog(); if (G.phase === 'story') {
    SMS.forEach(([a, who, t], i) => { if (p >= a && !G.sent['s' + i] && (i || (c.running && c.kmh > 8))) { G.sent['s' + i] = 1; sms(who, t); } }); THOUGHTS.forEach(([a, t], i) => { if (p >= a && !G.sent['t' + i]) { G.sent['t' + i] = 1; ui.say(t, null, 6); } });
    if (p > 0.43 && c.faults.has('belt') && !c.beltBroken) breakBelt(); if (p > 0.27 && c.faults.has('bulb') && !c.bulbDead) { c.bulbDead = true; ui.say('Левая фара погасла. Лампа бывает на заправках.', null, 5); }
    if (p > 0.985 && c.kmh < 3 && c.d > 5) arrive(); else if (p > 0.972 && !G.sent.home) { G.sent.home = 1; ui.say('Фонарь горит. Гаражи справа, заезжай во двор и остановись.', null, 7); }
  } else { if (c.faults.has('belt') && !c.beltBroken && c.running && Math.random() < dt / 700) breakBelt(); if (c.faults.has('bulb') && !c.bulbDead && Math.random() < dt / 400) c.bulbDead = true; }
  NEWS.forEach((t, i) => { if (c.radio && c.radio < 4 && c.ign && p > 0.14 + i * 0.2 && !G.sent['n' + i]) { G.sent['n' + i] = 1; snd.one('news'); ui.say(t, 'Радио', 7); } });
  if (c.fuel < c.spec.tank * 0.08 && !G.sent.low) { G.sent.low = 1; ui.say('Горит лампа бензина. Где-то должна быть НАФТА.', null, 4); } if (c.fuel > c.spec.tank * 0.2) G.sent.low = 0;
}
function breakBelt() { G.car.beltBroken = true; snd.one('snap'); ui.say('Что-то хлопнуло под капотом, загорелся аккумулятор. Ремень. Беречь ток: лишний свет, печку и музыку выключить.', null, 9); }
async function arrive() {
  G.phase = 'free'; const c = G.car, h = G.hour - G.start; busy = true; release(); await new Promise((r) => setTimeout(r, 1800)); c.hand = true; document.exitPointerLock?.(); save();
  await ui.menu({ title: 'Дома', text: `${clock(G.hour)}. Двигатель ещё тикает, остывая. Отец молча обходит машину, кладёт ладонь на тёплый капот и кивает.\n\n«Хорошая».\n\n${c.spec.make} ${c.spec.model}\nВ пути ${Math.floor(h)} ч ${Math.round((h % 1) * 60)} мин, остановок: ${G.stat.stops}\nГлохла: ${G.stat.stalls}, вмятин: ${G.stat.bumps}\nОсталось денег: ${ui.money(G.money)}`, options: [['Посидеть в машине ещё минуту', 1]] });
  pickWeather(); busy = false; ui.say('Теперь она твоя по-настоящему. Гараж открыт, дорога никуда не делась, а на посылках можно заработать.', null, 8); save();
}

// ---------------------------------------------------------------- цикл
const M = new THREE.Matrix4(), carInv = new THREE.Matrix4(), q1 = new THREE.Quaternion(), eul = new THREE.Euler(), v3 = new THREE.Vector3(); let pitch = 0, roll = 0, cy = null, acc = 0, frame = 0, last = performance.now(), titleA = 0;
function poseCar(dt) {
  const c = G.car, h = (x, z) => { const p = local(x, z), q = R.project(p.x, p.z, c.s); return R.ground(q.s, q.d); }, fl = h(-0.75, -1.38), fr = h(0.75, -1.38), rl = h(-0.75, 1.34), rr = h(0.75, 1.34);
  const y = (fl + fr + rl + rr) / 4, P = Math.atan2((fl + fr - rl - rr) / 2, 2.72), Ro = Math.atan2((fl + rl - fr - rr) / 2, 1.5), first = cy == null || Math.abs(cy - y) > 3;
  pitch = first ? P : damp(pitch, P + clamp(c.ax * 0.0045, -0.03, 0.03), 9, dt); roll = first ? Ro : damp(roll, Ro + clamp(c.ay * 0.007, -0.05, 0.05), 8, dt); cy = first ? y : damp(cy, y, 16, dt);
  const j = c.kmh > 3 ? (Math.random() - 0.5) * 0.0035 * Math.min(1, c.kmh / 50) * (1 + (Math.abs(c.d) > R.HALF ? 5 : 0)) : 0; carG.position.set(c.x, cy + j, c.z); carG.rotation.set(pitch, -c.th, roll, 'YXZ'); carG.updateMatrixWorld(true); carInv.copy(carG.matrixWorld).invert(); G.slope = Math.sin(P); G.bank = Math.sin(Ro);
}
function tick(now) {
  requestAnimationFrame(tick); let dt = Math.min(0.1, (now - last) / 1000); last = now; if (dt <= 0) return; step(dt); render();
}
function step(dt) {
  frame++; const c = G.car; if (!c) return; const open = ui.isOpen(), sim = !G.paused && !(open && G.mode !== 'title') && ['drive', 'walk', 'inspect'].includes(G.mode); const drive = G.mode === 'drive';
  if (sim) {
    if (G.mode !== 'inspect') G.hour += (dt * R.SCALE) / 3600; const inp = drive ? { gas: +!!(keys.KeyW || keys.ArrowUp), brake: +!!(keys.KeyS || keys.ArrowDown), steer: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) } : { gas: 0, brake: 0, steer: 0 };
    const pr = R.project(c.x, c.z, c.s); c.s = pr.s; c.d = pr.d; const off = Math.abs(c.d) > R.HALF + 0.3, flat = R.flatness(c.s, c.d), cover = world.weather.cover; G.surf = { snow: off ? 1 : cover, off: off && flat < 0.5 }; const env = { mu: R.grip(c.s, c.d, cover), drag: off ? lerp(0.13, 0.02, flat) : 0.012 * cover, slope: G.slope || 0, bank: (G.bank || 0) * 0.6 };
    acc += dt; let n = 0; while (acc > 1 / 120 && n++ < 14) { acc -= 1 / 120; c.drive(inp, env, 1 / 120); } if (n >= 14) acc = 0;
    if (drive && keys.KeyI && starterHold > -1) { starterHold += dt; const was = c.cranking; if (starterHold > 0.25) { if (c.starter(true, dt) === 'start') { starterHold = -99; snd.one('click'); if (!G.sent.first) { G.sent.first = 1; ui.say('Завелась. Пусть чуть прогреется. И печку.', null, 4); } } else if (!was && !c.cranking && starterHold < 0.4) ui.say('Щёлк. Аккумулятор сел. Телефон (M): попросить прикурить.', null, 5); } } else c.starter(false, dt);
    for (const [bx, bz] of [[0, -1.45], [0, 0], [0, 1.45]]) { const p = local(bx, bz), hit = world.hit(p.x, p.z, c.s, 0.85); if (hit) { c.x += hit.x * hit.depth; c.z += hit.z * hit.depth; const wx = c.vx * Math.sin(c.th) + c.vy * Math.cos(c.th), wz = -c.vx * Math.cos(c.th) + c.vy * Math.sin(c.th), vn = wx * hit.x + wz * hit.z; if (vn < 0) { bump(-vn); const nx = wx - hit.x * vn * 1.25, nz = wz - hit.z * vn * 1.25; c.vx = nx * Math.sin(c.th) - nz * Math.cos(c.th); c.vy = nx * Math.cos(c.th) + nz * Math.sin(c.th); c.r *= 0.5; } } }
    if (c.s < R.S_MIN + 60 || c.s > R.S_MAX - 60) { const e = c.s < 0 ? R.S_MIN + 60 : R.S_MAX - 60, p = R.at(e, c.d); c.x = p.x; c.z = p.z; c.s = e; c.vx *= 0.3; ui.say('Дальше дорога перекрыта. Не сегодня.', null, 3); }
    const ev = c.systems({ temp: outT(), storm: world.weather.storm, inside: drive, sun: 1 - world.night }, dt); for (const e of ev) { if (e === 'overheat') ui.say('Стрелка в красном! Остановиться, заглушить, капот.', null, 6); else { G.stat.stalls++; ui.say({ nofuel: 'Заглохла. Бензин кончился. Телефон (M) поможет.', boil: 'Закипела. Из-под капота пар. Ждать и доливать.', dead: 'Свет гаснет, двигатель глохнет. Аккумулятор пустой.' }[e], null, 6); } }
    if (drive && G.surf.off && c.kmh < 2 && (inp.gas || inp.brake)) { stuckT += dt; if (stuckT > 5) { stuckT = -25; ui.say('Сели крепко. Телефон (M): трактор или лопата.', null, 5); } }
    if (c.turn && Math.abs(c.steer) > 0.09 && Math.sign(c.steer) === c.turn) G.turned = true; if (c.turn && G.turned && Math.abs(c.steer) < 0.015) { c.turn = 0; G.turned = false; }
    if (G.mode !== 'inspect') story(dt); else if (G.demo > 0) { G.demo -= dt; c.ign = 2; c.rpm = damp(c.rpm, 1150, 3, dt); if (G.demo <= 0) { c.ign = 0; } }
    if (!drive) walk(dt);
  } else if (!sim && G.mode !== 'title') acc = 0;
  updateWeather(sim || G.mode === 'title' ? dt : 0); poseCar(dt);
  const b0 = blinkOn; blinkT += dt; blinkOn = (c.turn || c.hazard) && c.power && (c.ign || c.hazard) ? blinkT % 0.72 < 0.36 : false; if (b0 !== blinkOn && drive) snd.one(blinkOn ? 'tick' : 'tock');
  camera(dt); world.stream(G.mode === 'walk' || G.mode === 'inspect' ? me.s : c.s); const glare = updateTraffic(sim ? dt : 0);
  // свет
  const pw = c.power ? clamp(c.battery * 3.2, 0.12, 1) * (c.cranking ? 0.4 : 1) : 0, on = c.lights === 2 ? pw : 0, one = c.bulbDead ? 0.55 : c.faults.has('bulb') && Math.sin(world.time * 23) > 0.9 ? 0.8 : 1; spot.intensity = on * one * (c.high ? 290 : 165) * (c.bright ? 1.4 : 1); spot.angle = c.high ? 0.6 : 0.72; spot.target.position.set(c.bulbDead ? 1.5 : 0, c.high ? 0.7 : 0.1, -22);
  const br = c.brk > 0.05 && !(c.gear === 0 && c.auto); body.lampM.emissiveIntensity = c.lights === 2 ? 9 * pw : c.lights ? 1.2 * pw : 0; body.rearM.emissiveIntensity = pw * ((c.lights ? 1.1 : 0) + (br ? 3 : 0)); rearL.intensity = pw * ((c.lights ? 0.8 : 0) + (br ? 2.5 : 0)); rearL.distance = drive ? 3.4 : 9; rearL.position.z = drive ? 4.6 : 2.9; body.turnL.emissiveIntensity = blinkOn && (c.turn < 0 || c.hazard) ? 5 : 0; body.turnR.emissiveIntensity = blinkOn && (c.turn > 0 || c.hazard) ? 5 : 0;
  body.wheels.forEach((w) => { w.sp.rotation.x -= (c.vx / 0.315) * dt; if (w.front) w.st.rotation.y = -c.steer; }); body.visible = !drive; cabin.g.visible = drive; for (const m of envMats) m.envMapIntensity = lerp(0.75, 0.05, world.night) + world.lampNear * world.night * 0.08;
  world.hour = G.hour; world.update(dt, cam, camVel, carInv, clamp(spot.intensity / 170, 0, 1.6));
  if (drive) { const amb = world.uSky.uHor.value.clone().multiplyScalar(1.5).add(new THREE.Color(0.1, 0.05, 0.017).multiplyScalar(world.lampNear * world.night)).addScalar(on * 0.012 * (1 + world.weather.storm * 3)); const inTown = R.POIS.some((p) => p.kind === 'fuel' && Math.abs(c.s - p.s) < 9 && Math.abs(c.d - 17) < 5); cabin.update(c, { blink: blinkOn, lcd: c.radio ? (Math.floor(world.time / 4) % 3 ? STATIONS[c.radio].name : clock(G.hour)) : clock(G.hour), night: world.night > 0.5, snow: inTown ? 0 : world.weather.snow * (0.5 + world.weather.storm), amb, glare: new THREE.Color(1, 0.88, 0.68).multiplyScalar(glare * 0.55 * world.night) }, sim ? dt : 0); if (cabin.wiped) snd.one('wiper'); c.dirty = 0; }
  if (live()) pick(); else { hover = null; ui.hint(); }
  snd.update({ car: G.mode === 'title' ? null : c, inside: drive, wind: world.weather.wind, storm: world.weather.storm, surf: G.surf, horn, scrape: scraping, paused: G.paused || G.mode === 'site' }, dt); film.uniforms.t.value = (world.time * 7.13) % 1;
}
function walk(dt) {
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), l = Math.hypot(f, r) || 1, sp = (keys.ShiftLeft ? 4.2 : 2.3) / l, vx = (Math.sin(me.yaw) * f + Math.cos(me.yaw) * r) * sp, vz = (-Math.cos(me.yaw) * f + Math.sin(me.yaw) * r) * sp; me.x += vx * dt; me.z += vz * dt; me.v = damp(me.v, f || r ? Math.hypot(vx, vz) : 0, 10, dt); const b = me.bob; me.bob += me.v * dt * 2.1; if (Math.floor(b / Math.PI) !== Math.floor(me.bob / Math.PI) && me.v > 0.5) snd.one('step');
  const c = G.car, dx = me.x - c.x, dz = me.z - c.z, lx = dx * Math.cos(c.th) + dz * Math.sin(c.th), lz = -dx * Math.sin(c.th) + dz * Math.cos(c.th), ox = 1.16 - Math.abs(lx), oz = 2.6 - Math.abs(lz); if (ox > 0 && oz > 0) { const p = ox < oz ? local(Math.sign(lx || -1) * 1.16, lz) : local(lx, Math.sign(lz) * 2.6); me.x = p.x; me.z = p.z; }
  const h = world.hit(me.x, me.z, me.s, 0.3); if (h) { me.x += h.x * h.depth; me.z += h.z * h.depth; } const p = R.project(me.x, me.z, me.s); me.s = p.s; me.d = p.d; const far = Math.hypot(me.x - c.x, me.z - c.z); if (far > 90) { me.x -= vx * dt; me.z -= vz * dt; ui.say('Далеко от машины лучше не уходить.', null, 2.5); }
}
function camera(dt) {
  const c = G.car; prevCam.copy(cam.position);
  if (G.mode === 'title') { titleA += dt * 0.035; const a = 2.55 + Math.sin(titleA) * 0.35, p = local(Math.sin(a) * 5.6 - 1.6, -Math.cos(a) * -5.9); const q = R.project(p.x, p.z, c.s); cam.position.set(p.x, R.ground(q.s, q.d) + 1.25, p.z); const t = local(-1.9, 0); cam.lookAt(t.x, carG.position.y + 1.05, t.z); }
  else if (G.mode === 'drive') { const back = Math.abs(look.yaw) > 1.7 ? 1 : 0; head.x = damp(head.x, clamp(-c.ay * 0.006, -0.05, 0.05), 5, dt); head.z = damp(head.z, clamp(c.ax * 0.007, -0.05, 0.05), 5, dt); head.y = damp(head.y, 0, 7, dt); cam.position.copy(EYE); cam.position.x += head.x + back * 0.12; cam.position.y += head.y; cam.position.z += head.z; cam.position.applyMatrix4(carG.matrixWorld); if (!locked() && !mouse.down) { look.yaw = damp(look.yaw, 0, Math.abs(look.yaw) < 0.4 && c.kmh > 20 ? 1 : 0, dt); } const idle = c.running && c.kmh < 4 ? Math.sin(world.time * 71) * 0.0005 * (c.faults.has('misfire') ? 3 : 1) : 0; q1.setFromEuler(eul.set(look.pitch + idle + (c.cranking ? Math.sin(world.time * 60) * 0.0016 : 0), -look.yaw - c.steer * 0.12, 0, 'YXZ')); cam.quaternion.setFromRotationMatrix(M.extractRotation(carG.matrixWorld)).multiply(q1); }
  else { const y = R.ground(...(() => { const p = R.project(me.x, me.z, me.s); return [p.s, p.d]; })()); me.y = Math.abs((me.y ?? y) - y) > 2 ? y : damp(me.y ?? y, y, 10, dt); cam.position.set(me.x, me.y + 1.68 + Math.sin(me.bob * 2) * 0.022 * clamp(me.v / 2), me.z); cam.quaternion.setFromEuler(eul.set(me.pitch, -me.yaw, 0, 'YXZ')); }
  cam.updateMatrixWorld(); camVel.copy(cam.position).sub(prevCam); if (camVel.length() > 6 || dt <= 0) camVel.set(0, 0, 0); else camVel.divideScalar(dt);
}
function pick() {
  scraping = false; if (G.mode === 'drive') { ray.setFromCamera(locked() ? { x: 0, y: 0 } : mouse, cam); ray.far = 1.35; const h = ray.intersectObjects(cabin.items, false)[0]; hover = h ? h.object.userData.id : null; canvas.style.cursor = hover ? 'pointer' : ''; ui.hint('', hover ? NAMES[hover]() : ''); return; }
  hover = null; point = null; let best = 9; const fx = Math.sin(me.yaw), fz = -Math.cos(me.yaw); for (const p of points()) { const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz); if (d > p.r + 0.35) continue; const s = d - (d > 0.3 ? (dx * fx + dz * fz) / d : 1) * 0.8; if (s < best) { best = s; point = p; } }
  ui.hint(point ? 'F' : '', point?.text || ''); if (point && !point.fn && (keys.KeyF || keys.KeyE || (mouse.down && locked()))) { scraping = true; const c = G.car; c.frost = Math.max(0, c.frost - 0.0035); if (c.frost < 0.35) cabin.wipeAll(); if (c.frost < 0.04) ui.say('Чисто. Пальцы потом отойдут.', null, 3); }
}
function render() {
  renderer.shadowMap.needsUpdate = spot.intensity > 0 && frame % 2 === 0;
  if (G.mode === 'drive' && frame % (low ? 5 : 3) === 0) { v3.set(0, 1.3, 0.9).applyMatrix4(carG.matrixWorld); mirCam.position.copy(v3); mirCam.quaternion.setFromRotationMatrix(M.extractRotation(carG.matrixWorld)).multiply(q1.setFromEuler(eul.set(-0.03, Math.PI, 0, 'YXZ'))); cabin.g.visible = false; world.fl.visible = false; const sh = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(cabin.rt); renderer.clear(); renderer.render(scene, mirCam); renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = sh; cabin.g.visible = true; world.fl.visible = true; }
  comp.render();
}

// ---------------------------------------------------------------- сценарий
const LAMP = 24; // машина на площадке под фонарём
function setCar(spec, faults) { G.spec = spec; G.car = new Car(spec, faults); mountCar(spec); snd.setEngine(spec.cyl); cy = null; }
async function newGame() {
  Object.assign(G, { money: BUDGET, phase: 'story', hour: 15.65, inv: {}, msgs: [], sent: {}, job: null, stat: { stops: 0, stalls: 0, bumps: 0 } }); G.mode = 'site'; await ui.fade(true); const photos = shots(); ui.clear(); ui.fade(false);
  const spec = await ui.site(photos, G.money); G.money -= TICKET; G.mode = 'site'; await ui.train([`«Алло, по ${spec.make}… Да, ещё стоит. Приезжай, посмотришь».`, `${spec.seller} встретит у станции. Конверт во внутреннем кармане, проверяю его каждые десять минут.`, 'Мама просила не покупать первую попавшуюся. Папа сказал: проверь пороги и послушай на холодную.', 'Вильковск. Снег почти перестал. Обратно я поеду уже не на поезде.']);
  await ui.fade(true); const pool = [...spec.pool].sort(() => Math.random() - 0.5).slice(0, spec.n); setCar(spec, pool); place(G.car, R.START_S + LAMP - 6, 15, 0.35); G.checked = new Set(); G.deal = {}; G.found = []; Object.assign(world.weather, { snow: 0.2, storm: 0, cover: 0.12, clear: 0 }); world.stream(G.car.s, true); cabin.fillSnow();
  const p = local(-3.4, -5.6); Object.assign(me, { x: p.x, z: p.z, s: G.car.s, yaw: G.car.th + 2.55, pitch: -0.08, y: undefined }); const sp = local(-2.7, -1.1), q = R.project(sp.x, sp.z, G.car.s); seller.position.set(sp.x, R.ground(q.s, q.d), sp.z); seller.rotation.y = Math.atan2(me.x - sp.x, me.z - sp.z); seller.visible = true; G.mode = 'inspect'; ui.fade(false); await ui.help(); ui.say('Приехал? Ну вот она. Смотри, щупай, заводи.', spec.seller, 5); setTimeout(() => G.mode === 'inspect' && ui.say('Обойти машину и проверить всё подозрительное. Каждый косяк потом пригодится в торге.', null, 7), 6500);
}
function resume(d) { setCar(CARS.find((c) => c.id === d.car.id), []); G.car.load_(d.car); const { car, weather, ...rest } = d; Object.assign(G, rest); Object.assign(world.weather, weather); world.stream(G.car.s, true); G.mode = 'drive'; if (G.phase === 'free') pickWeather(); ui.say(`До дома ${R.kmLeft(G.car.s)} км.`, null, 4); }

async function boot() {
  makeTraffic(); world.parked = [0x5a6068, 0x7a3a30, 0x43523f].map((color, i) => bake({ ...CARS[[3, 2, 1][i]], color }, true)); setCar(CARS[0], []); place(G.car, R.START_S + LAMP - 5, 16.5, -0.5); G.car.lights = 1; G.hour = 19; Object.assign(world.weather, { snow: 0.45, storm: 0.12, cover: 0.6 }); target = { ...world.weather }; world.stream(G.car.s, true); requestAnimationFrame(tick); setTimeout(() => ui.fade(false), 300);
  const d = store.get(SAVE); for (;;) { const v = await ui.title({ canContinue: !!d?.car, quality: prefs.quality }); snd.init(); snd.setEngine(G.spec.cyl); if (v === 'quality') { toggleQ(); return; } if (v === 'continue') { await ui.fade(true); resume(d); ui.fade(false); } else await newGame(); break; }
}
if (import.meta.env.DEV) window.__cs = { actions, setCar, save, adv: (s) => { for (let i = 0; i < s * 30; i++) step(1 / 30); render(); }, G, world, scene, cam, renderer, look, me, keys, R, step, render, get cabin() { return cabin; }, place, get target() { return target; }, traffic, spot, bloom };
boot();
