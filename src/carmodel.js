// Кузов снаружи и салон изнутри. Локальные оси: -Z вперёд, +X вправо, Y=0 — земля.
import * as THREE from 'three';
import { canvasTex } from './world.js';
import { clamp, lerp, rng, damp } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const std = (color, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
function beam(a, b, w, h, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, a.distanceTo(b)), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5); m.lookAt(b); return m;
}
function quad(a, b, c, d, mat, nx = 1, ny = 1) { // a,b низ; c,d верх (a-b, d-c)
  const pos = [], uv = [], idx = [];
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
    const p = a.clone().lerp(b, x / nx).lerp(d.clone().lerp(c, x / nx), y / ny); pos.push(p.x, p.y, p.z); uv.push(x / nx, y / ny);
    if (x < nx && y < ny) { const k = y * (nx + 1) + x; idx.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

const TIRE = std(0x0c0c0d, 0.95), RIM = std(0x9a9da1, 0.35, 0.8), BLACK = std(0x101113, 0.7), CHROME = std(0xc8ccd0, 0.18, 0.95), GLASS = std(0x0a0f14, 0.08, 0.4);
let wheelGeo, blobM;
// мягкая тень под машиной, чтобы она не висела над снегом
function blob() {
  blobM ||= new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (c) => { const q = c.createRadialGradient(64, 64, 18, 64, 64, 64); q.addColorStop(0, 'rgba(0,0,0,.8)'); q.addColorStop(0.55, 'rgba(0,0,0,.45)'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(0, 0, 128, 128); }), color: 0x05070c, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.7).rotateX(-Math.PI / 2), blobM); m.position.y = 0.035; m.renderOrder = 1; return m;
}
export function buildBody(spec) {
  const g = new THREE.Group(), kind = spec.look.kind, paint = std(spec.color, 0.32, 0.35);
  const hatch = spec.body === 'hatch', wagon = spec.body === 'wagon';
  const F = hatch ? 2.1 : 2.32, Rr = hatch ? -1.95 : -2.36, xf = 1.38, xr = -1.34, W = hatch ? 1.6 : 1.74;
  const deck = wagon || hatch ? 0.94 : 0.95, nose = kind === 'bavar' ? 0.74 : kind === 'merten' ? 0.77 : 0.82;
  const sh = new THREE.Shape(); sh.moveTo(F - 0.04, 0.27); sh.lineTo(F, 0.5); sh.lineTo(F - 0.07, nose - 0.03); sh.quadraticCurveTo(F - 0.12, nose, F - 0.24, nose + 0.02);
  sh.quadraticCurveTo(1.5, 0.92, 0.95, 0.955); sh.lineTo(-1.5, 0.965); sh.lineTo(Rr + 0.12, deck); sh.quadraticCurveTo(Rr, deck - 0.02, Rr, deck - 0.14); sh.lineTo(Rr + 0.03, 0.3);
  sh.lineTo(xr - 0.38, 0.27); sh.absarc(xr, 0.33, 0.375, Math.PI + 0.16, -0.16, true); sh.lineTo(xf - 0.38, 0.24); sh.absarc(xf, 0.33, 0.375, Math.PI + 0.16, -0.16, true); sh.closePath();
  const bev = 0.055, body = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: W - bev * 2, bevelSize: bev * 0.6, bevelThickness: bev, bevelSegments: 3, curveSegments: 14 }).translate(0, 0, -(W - bev * 2) / 2).rotateY(Math.PI / 2), paint);
  body.castShadow = true; g.add(body);
  const add = (w, h, d, x, y, z, m) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); g.add(q); return q; };
  add(W - 0.12, 0.3, 3.9, 0, 0.36, 0, BLACK);
  // остекление
  const b = W / 2 - 0.07, t = b - 0.14, z0 = -0.98, z1 = wagon ? 2.2 : hatch ? 1.8 : 1.62, t0 = -0.28, t1 = wagon ? 1.95 : hatch ? 1.12 : 0.95, yb = 0.94, yt = 1.4;
  const P = [V(-b, yb, z0), V(b, yb, z0), V(b, yb, z1), V(-b, yb, z1), V(-t, yt, t0), V(t, yt, t0), V(t, yt, t1), V(-t, yt, t1)];
  g.add(quad(P[1], P[0], P[4], P[5], GLASS), quad(P[2], P[1], P[5], P[6], GLASS), quad(P[3], P[2], P[6], P[7], GLASS), quad(P[0], P[3], P[7], P[4], GLASS));
  const roof = new THREE.Mesh(new THREE.BoxGeometry(t * 2 + 0.05, 0.055, t1 - t0 + 0.08), paint); roof.position.set(0, yt + 0.01, (t0 + t1) / 2); roof.castShadow = true; g.add(roof);
  const snowM = new THREE.MeshLambertMaterial({ color: 0xc8d1da }); g.snow = new THREE.Group();
  const sr = new THREE.Mesh(new THREE.BoxGeometry(t * 2 - 0.04, 0.05, t1 - t0 - 0.05), snowM); sr.position.set(0, yt + 0.055, (t0 + t1) / 2); g.snow.add(sr); g.add(g.snow);
  for (const [i, j] of [[0, 4], [1, 5], [2, 6], [3, 7]]) g.add(beam(P[i], P[j], 0.06, 0.055, paint));
  for (const sx of [-1, 1]) {
    g.add(beam(V(sx * (b + 0.005), yb, 0.33), V(sx * (t + 0.01), yt, 0.33), 0.09, 0.03, BLACK)); if (wagon) g.add(beam(V(sx * (b + 0.005), yb, 1.35), V(sx * (t + 0.01), yt, 1.3), 0.09, 0.04, paint));
    add(0.03, 0.05, 3.3, sx * (W / 2 + 0.005), 0.56, 0, BLACK); for (const z of [-0.55, 0.5]) add(0.012, 0.6, 0.012, sx * (W / 2 + 0.002), 0.64, z + 0.88, BLACK), add(0.03, 0.03, 0.16, sx * (W / 2 + 0.01), 0.8, z + 0.65, kind === 'merten' ? CHROME : BLACK);
    add(0.17, 0.12, 0.09, sx * (W / 2 + 0.06), 1.0, -0.78, paint);
  }
  // передок
  const lampM = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.1, emissive: 0xffe2a8, emissiveIntensity: 0 }), rearM = new THREE.MeshStandardMaterial({ color: 0x6d0d0b, roughness: 0.25, emissive: 0xff1a08, emissiveIntensity: 0 });
  const amb = () => new THREE.MeshStandardMaterial({ color: 0x9a5412, roughness: 0.3, emissive: 0xff8000, emissiveIntensity: 0 }), turnL = amb(), turnR = amb();
  const round = (x, y, r, z) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.06, 24).rotateX(Math.PI / 2), lampM); q.position.set(x, y, z); g.add(q); const k = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 24), CHROME); k.position.set(x, y, z - 0.03); g.add(k); };
  const zf = -F + 0.015, half = W / 2;
  if (kind === 'bavar') { add(W - 0.16, 0.2, 0.05, 0, 0.62, zf - 0.01, BLACK); for (const s of [-1, 1]) { round(s * (half - 0.2), 0.625, 0.085, zf - 0.03); round(s * (half - 0.41), 0.625, 0.075, zf - 0.03); const k = add(0.13, 0.19, 0.05, s * 0.075, 0.63, zf - 0.03, CHROME); k.scale.setScalar(1); add(0.105, 0.16, 0.05, s * 0.075, 0.63, zf - 0.036, BLACK); } }
  else if (kind === 'merten') { for (const s of [-1, 1]) { round(s * (half - 0.21), 0.66, 0.115, zf - 0.02); round(s * (half - 0.46), 0.64, 0.085, zf - 0.02); } add(0.62, 0.2, 0.05, 0, 0.67, zf - 0.02, CHROME); for (let i = 0; i < 4; i++) add(0.57, 0.032, 0.05, 0, 0.6 + i * 0.045, zf - 0.028, BLACK); add(0.02, 0.09, 0.02, 0, 0.83, zf + 0.1, CHROME); }
  else { const w = kind === 'norden' ? 0.36 : 0.32; for (const s of [-1, 1]) add(w, 0.17, 0.06, s * (half - 0.1 - w / 2), 0.67, zf - 0.02, lampM); add(kind === 'norden' ? 0.74 : 0.86, 0.19, 0.05, 0, 0.67, zf - 0.015, BLACK); if (kind === 'norden') { const k = add(0.74, 0.02, 0.05, 0, 0.67, zf - 0.03, CHROME); k.rotation.z = 0.25; for (const y of [0.575, 0.765]) add(0.76, 0.015, 0.055, 0, y, zf - 0.03, CHROME); } }
  for (const s of [-1, 1]) { add(0.12, 0.06, 0.05, s * (half - 0.16), 0.46, zf - 0.07, s < 0 ? turnL : turnR); }
  add(W + 0.02, 0.15, 0.14, 0, 0.42, zf + 0.02, kind === 'merten' ? paint : BLACK); add(W + 0.02, 0.16, 0.14, 0, 0.45, -Rr - 0.01, kind === 'merten' ? paint : BLACK);
  const zr = -Rr + 0.015; for (const s of [-1, 1]) { if (wagon) add(0.15, 0.5, 0.05, s * (half - 0.1), 0.76, zr, rearM); else add(0.36, 0.16, 0.05, s * (half - 0.23), 0.74, zr, rearM); add(0.1, 0.05, 0.055, s * (half - 0.12), wagon ? 0.55 : 0.63, zr + 0.003, s < 0 ? turnL : turnR); }
  if (wagon) add(W - 0.42, 0.42, 0.04, 0, 0.72, zr - 0.02, paint);
  const pl = canvasTex(256, 56, (c) => { c.fillStyle = '#ecebe2'; c.fillRect(0, 0, 256, 56); c.fillStyle = '#1f3f96'; c.fillRect(0, 0, 28, 56); c.fillStyle = '#111'; c.font = '700 42px "Arial Narrow", Arial'; c.textAlign = 'center'; c.fillText('VL 4' + (spec.year % 100) + 'K', 140, 43); });
  const pm = new THREE.MeshLambertMaterial({ map: pl }); for (const z of [zf - 0.06, zr + 0.075]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.11), pm); q.position.set(0, z < 0 ? 0.42 : wagon ? 0.62 : 0.47, z); if (z < 0) q.rotation.y = Math.PI; g.add(q); }
  // колёса
  wheelGeo ||= { t: new THREE.CylinderGeometry(0.315, 0.315, 0.2, 28).rotateZ(Math.PI / 2), r: new THREE.CylinderGeometry(0.2, 0.2, 0.205, 20).rotateZ(Math.PI / 2) };
  g.wheels = [];
  for (const [x, z, front] of [[-1, -xf, 1], [1, -xf, 1], [-1, -xr, 0], [1, -xr, 0]]) {
    const st = new THREE.Group(), sp = new THREE.Group(); st.position.set(x * (W / 2 - 0.11), 0.315, z); const tr = new THREE.Mesh(wheelGeo.t, TIRE); tr.castShadow = true; sp.add(tr, new THREE.Mesh(wheelGeo.r, RIM));
    for (let i = 0; i < 5; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.05, 0.09), BLACK); const a = (i / 5) * 6.283; q.position.set(0, Math.sin(a) * 0.13, Math.cos(a) * 0.13); q.rotation.x = -a; sp.add(q); }
    st.add(sp); g.add(st); g.wheels.push({ st, sp, front });
  }
  g.add(blob());
  Object.assign(g, { lampM, rearM, turnL, turnR, half: W / 2, front: F, rear: -Rr, paint });
  return g;
}

// ---------------------------------------------------------------- салон
export const EYE = V(-0.37, 1.16, 0.12);
const WS = { b: 0.71, t: 0.59, p0: V(0, 0.965, -0.97), p1: V(0, 1.4, -0.3) };
WS.h = WS.p0.distanceTo(WS.p1);
const TW = 512, PX = TW / (WS.b * 2), TH = Math.round(WS.h * PX);

const GLASS_FS = `varying vec2 vUv; uniform sampler2D uSnow; uniform float uFog,uFrost,uSide; uniform vec3 uAmb,uGlare,uIn;
float h(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  float s=uSide>.5?0.:texture2D(uSnow,vUv).a;
  vec2 p=vUv*vec2(1.8,1.);
  float f1=n(p*7.)*.5+n(p*23.)*.3+n(p*90.)*.2;
  float edge=min(min(vUv.x,1.-vUv.x)*2.2,(1.-vUv.y)*1.5); // от печки оттаивает снизу и от центра
  float need=uSide>.5?.35+.4*f1:clamp(.08+(1.-vUv.y)*.5+edge*.28+f1*.3,0.,1.);
  float frost=smoothstep(need-.12,need+.14,uFrost*1.25)*(uFrost>.004?1.:0.);
  // перья инея: вытянутый гребневой шум, повёрнутый крупным шумом
  float an=n(p*2.6)*6.3; mat2 ro=mat2(cos(an),-sin(an),sin(an),cos(an)); vec2 q=ro*p;
  float r1=1.-abs(2.*n(q*vec2(16.,85.))-1.), r2=1.-abs(2.*n(q.yx*vec2(34.,150.)+7.)-1.);
  float cryst=.62+.26*r1*r1+.16*r2*r2*r1;
  float fr=frost*(.70+.29*cryst);
  float fg=smoothstep(need*.8-.2,need*.8+.35,uFog*1.2)*.8*(.9+.1*n(p*140.));
  if(uFog<.004) fg=0.;
  vec3 light=uAmb+uGlare*.5;
  float a=1.-(1.-s*.93)*(1.-fr)*(1.-fg);
  vec3 c=mix(mix(light*.92,light*1.25*cryst,fr),light*1.05,s*.8)+uIn*(fg*.6+fr*.3);
  gl_FragColor=vec4(c,clamp(a+.015,0.,.985));
}`;

export function buildCabin(spec) {
  const g = new THREE.Group(), K = spec.look, items = [], glow = new THREE.Color(K.glow);
  const r = rng(12), grain = canvasTex(128, 128, (c) => { const im = c.createImageData(128, 128); for (let i = 0; i < 16384; i++) { const v = 205 + r() * 50; im.data.set([v, v, v, 255], i * 4); } c.putImageData(im, 0, 0); }, { repeat: true }); grain.repeat.set(5, 5);
  const mat = (c, ro = 0.85) => { const m = std(c, ro); m.map = grain; return m; };
  const mDash = mat(K.dash), mTrim = mat(K.trim, 0.5), mSeat = mat(K.seat, 1), mRoof = mat(0x8f8a80, 1), mDoor = mat(new THREE.Color(K.dash).lerp(new THREE.Color(K.seat), 0.5).getHex());
  const add = (w, h, d, x, y, z, m, p = g) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); p.add(q); return q; };
  const back = []; // материалы с подсветкой
  const label = (w, h, draw, k = 1) => { const t = canvasTex(w, h, draw); const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: glow, emissiveIntensity: 0, roughness: 0.7 }); m.userData.k = k; back.push(m); return m; };

  // --- капот перед стеклом
  const hg = new THREE.PlaneGeometry(1.52, 1.3, 14, 12), hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), t = (hp.getY(i) + 0.65) / 1.3, rib = Math.exp(-(((Math.abs(x) - 0.42) / 0.05) ** 2)) * 0.012; hp.setXYZ(i, x * (1 - t * 0.09), 0.945 - 0.15 * t * t - 0.07 * (x / 0.76) ** 4 + rib, -0.99 - t * 1.28); }
  hg.computeVertexNormals(); const hood = new THREE.Mesh(hg, std(spec.color, 0.34, 0.35)); g.add(hood);
  if (K.kind === 'merten') { const st = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.004, 6, 20), CHROME); st.position.set(0, 0.85, -2.2); g.add(st); }

  // --- торпедо: профиль, вытянутый по ширине
  const s = new THREE.Shape(); s.moveTo(1.0, 0.93); s.quadraticCurveTo(0.8, 0.955, 0.6, 0.925); s.quadraticCurveTo(0.545, 0.915, 0.54, 0.87); s.lineTo(0.5, 0.7); s.lineTo(0.56, 0.52); s.lineTo(1.0, 0.45); s.closePath();
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 1.48, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.74).rotateY(Math.PI / 2), mDash));
  add(0.62, 0.035, 0.012, 0.42, 0.79, -0.514, mTrim).rotation.x = -0.22;
  const glove = add(0.5, 0.16, 0.01, 0.46, 0.66, -0.515, mDoor); glove.rotation.x = 0.33;
  // --- щиток
  const bin = new THREE.Group(); bin.position.set(-0.37, 0.876, -0.49); bin.rotation.x = -0.3; g.add(bin);
  const GW = 0.4, GH = 0.158, FW = 1200, FH = 474;
  const D = { fuel: [120, 262, 92, 205, 335], speed: [400, 237, 198, 135, 405], tach: [800, 237, 198, 135, 405], temp: [1080, 262, 92, 205, 335] };
  const face = label(FW, FH, (c) => {
    c.fillStyle = '#060607'; c.fillRect(0, 0, FW, FH); c.textAlign = 'center'; c.textBaseline = 'middle';
    const dial = (o, n, sub, txt, red, big) => {
      const [x, y, R, a0, a1] = o; c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, R + 6, 0, 7); c.stroke();
      for (let i = 0; i <= n * sub; i++) { const t = i / (n * sub), a = lerp(a0, a1, t) * Math.PI / 180, M = i % sub === 0, l = M ? R * 0.15 : R * 0.08; c.strokeStyle = t >= red ? '#ff3b20' : '#f2f2ee'; c.lineWidth = M ? 5 : 2.5; c.beginPath(); c.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); c.lineTo(x + Math.cos(a) * (R - l), y + Math.sin(a) * (R - l)); c.stroke(); if (M) { const q = txt(i / sub); if (q !== '') { c.fillStyle = '#f5f5f0'; c.font = `600 ${big}px "Helvetica Neue", Arial`; c.fillText(q, x + Math.cos(a) * R * 0.7, y + Math.sin(a) * R * 0.7); } } }
    };
    dial(D.speed, spec.maxKmh / 20, 2, (i) => String(i * 20), 2, 25); dial(D.tach, 7, 4, (i) => String(i), spec.redline / 7000, 36);
    dial(D.fuel, 4, 1, (i) => ['0', '', '½', '', '1'][i], 2, 24); dial(D.temp, 4, 1, (i) => ['C', '', '', '', 'H'][i], 0.95, 24);
    c.font = '500 21px "Helvetica Neue", Arial'; c.fillStyle = '#d8d8d2'; c.fillText('km/h', 400, 175); c.fillText('1/min x1000', 800, 175); c.fillText(spec.make, 800, 330);
    c.font = '22px Arial'; c.fillText('⛽', 120, 285); c.fillText('°C', 1080, 285);
  }, 0.95);
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), face); bin.add(fp);
  const px = (x, y) => [(x / FW - 0.5) * GW, (0.5 - y / FH) * GH];
  const nm = new THREE.MeshStandardMaterial({ color: 0xff4a14, emissive: 0xff3a08, emissiveIntensity: 0.12, roughness: 0.6 }), needles = {};
  for (const [k, [x, y, R]] of Object.entries(D)) { const l = (R / FW) * GW * 0.88, n = new THREE.Mesh(new THREE.BoxGeometry(l, l > 0.04 ? 0.0021 : 0.0016, 0.0012).translate(l * 0.42, 0, 0), nm), q = px(x, y); n.position.set(q[0], q[1], 0.005); bin.add(n); const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 20).rotateX(Math.PI / 2), BLACK); cap.position.set(q[0], q[1], 0.006); cap.scale.setScalar(R > 100 ? 1 : 0.6); bin.add(cap); needles[k] = n; }
  const warn = canvasTex(1024, 128, () => {}), wm = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.025), new THREE.MeshBasicMaterial({ map: warn, transparent: true, color: new THREE.Color(1.5, 1.5, 1.5) })); wm.position.set(0, -GH * 0.4, 0.004); bin.add(wm);
  const odo = canvasTex(256, 48, () => {}), om = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.0094), new THREE.MeshBasicMaterial({ map: odo })); om.position.set(px(400, 340)[0], px(400, 335)[1], 0.003); bin.add(om);
  const hoodG = new THREE.CylinderGeometry(0.235, 0.235, 0.17, 28, 1, true, Math.PI * 0.62, Math.PI * 0.76).rotateX(Math.PI / 2).scale(1, 0.52, 1), mH = mDash.clone(); mH.side = THREE.DoubleSide;
  const vis = new THREE.Mesh(hoodG, mH); vis.rotation.z = Math.PI; vis.position.set(0, -0.012, 0.045); bin.add(vis);
  add(0.44, 0.03, 0.08, 0, -0.095, 0.02, mDash, bin); for (const x of [-1, 1]) add(0.025, 0.16, 0.08, x * 0.212, -0.01, 0.01, mDash, bin);
  // --- руль
  const wheel = new THREE.Group(), tilt = new THREE.Group(); tilt.position.set(-0.37, 0.832, -0.335); tilt.rotation.x = -0.42; tilt.add(wheel); g.add(tilt);
  const leather = mat(0x141415, 0.6); wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.0135, 12, 56), leather));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.075, 0.04, 28).rotateX(Math.PI / 2), leather); hub.scale.x = 1.25; hub.position.z = -0.008; wheel.add(hub);
  for (const a of K.kind === 'norden' || K.kind === 'polana' ? [0, Math.PI, -Math.PI / 2] : [-0.16, Math.PI + 0.16, -1.2, -1.94]) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.034, 0.014), leather); q.position.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, -0.008); q.rotation.z = a; wheel.add(q); }
  const em = new THREE.Mesh(new THREE.CircleGeometry(0.012, 20), std(0x4a4d52, 0.4, 0.5)); em.position.z = 0.014; wheel.add(em);
  add(0.07, 0.07, 0.12, -0.37, 0.78, -0.43, mDash).rotation.x = -0.42;
  const stalkL = beam(V(-0.41, 0.815, -0.44), V(-0.56, 0.85, -0.42), 0.012, 0.012, BLACK), stalkR = beam(V(-0.33, 0.815, -0.44), V(-0.18, 0.85, -0.42), 0.012, 0.012, BLACK); g.add(stalkL, stalkR);

  // --- консоль
  const con = new THREE.Group(); con.position.set(0.0, 0.7, -0.485); con.rotation.set(-0.24, K.kind === 'bavar' ? -0.2 : -0.06, 0); g.add(con);
  add(0.27, 0.4, 0.05, 0, 0, -0.026, mDash, con); add(0.262, 0.008, 0.004, 0, 0.115, 0, mTrim, con);
  const hot = (id, m, pad = 0.004) => { m.userData.id = id; items.push(m); if (pad) { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox, q = new THREE.Mesh(new THREE.BoxGeometry(b.max.x - b.min.x + pad * 2, b.max.y - b.min.y + pad * 2, b.max.z - b.min.z + 0.012), new THREE.MeshBasicMaterial({ visible: false })); q.userData.id = id; m.add(q); items.push(q); } return m; };
  const btn = (id, x, y, w, h, txt, p = con) => { const m = label(160, Math.max(48, Math.round(160 * h / w)), (c, W, H) => { c.fillStyle = '#17171a'; c.fillRect(0, 0, W, H); c.strokeStyle = '#2c2c31'; c.lineWidth = 6; c.strokeRect(0, 0, W, H); c.fillStyle = '#f0ece4'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 ${Math.min(H * 0.56, 300 / Math.max(3, txt.length))}px "Helvetica Neue", Arial`; c.fillText(txt, W / 2, H / 2 + 2); }), q = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), [BLACK, BLACK, BLACK, BLACK, m, BLACK]); q.position.set(x, y, 0.004); p.add(q); return hot(id, q); };
  for (const x of [-0.066, 0.066]) { const v = new THREE.Group(); v.position.set(x, 0.158, 0.001); con.add(v); add(0.12, 0.062, 0.004, 0, 0, 0, BLACK, v); for (let i = 0; i < 5; i++) add(0.112, 0.004, 0.012, 0, -0.022 + i * 0.011, 0.004, mDoor, v).rotation.x = 0.5; }
  for (const x of [-0.68, 0.66]) { const v = new THREE.Group(); v.position.set(x, 0.85, -0.532); v.rotation.x = -0.2; g.add(v); add(0.1, 0.062, 0.006, 0, 0, 0, BLACK, v); for (let i = 0; i < 5; i++) add(0.094, 0.004, 0.012, 0, -0.022 + i * 0.011, 0.004, mDoor, v).rotation.x = 0.5; }
  // магнитола
  const lcd = canvasTex(512, 128, () => {}); add(0.21, 0.066, 0.01, 0, 0.066, 0.001, BLACK, con);
  const lcdM = new THREE.MeshBasicMaterial({ map: lcd }), lm = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.025), lcdM); lm.position.set(0, 0.08, 0.0068); con.add(lm);
  const knob = (id, x, y, R, p = con) => { const q = new THREE.Group(), c = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.92, R, 0.02, 24).rotateX(Math.PI / 2), std(0x1b1b1e, 0.6)); c.position.z = 0.012; const mk = new THREE.Mesh(new THREE.BoxGeometry(R * 0.16, R * 0.75, 0.003), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: glow, emissiveIntensity: 0 })); mk.position.set(0, R * 0.5, 0.0225); mk.material.userData.k = 1; back.push(mk.material); q.add(c, mk); q.position.set(x, y, 0); p.add(q); hot(id, c, 0.005); return q; };
  const kVol = knob('vol', -0.078, 0.078, 0.014); knob('station', 0.078, 0.078, 0.014);
  btn('radio', -0.045, 0.047, 0.04, 0.016, 'ON'); btn('station', 0.0, 0.047, 0.04, 0.016, 'SEEK'); btn('tape', 0.045, 0.047, 0.04, 0.016, 'TAPE');
  // печка
  const kFan = knob('fan', -0.07, -0.02, 0.022), kHeat = knob('heat', 0.07, -0.02, 0.022);
  const ring = (x, l, rr) => { const m = label(256, 256, (c) => { c.fillStyle = '#121214'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#eee'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 32px Arial'; l.forEach((q, i) => { const a = (-210 + (240 * i) / (l.length - 1)) * Math.PI / 180; c.fillStyle = q === '●' ? (i ? '#ff5030' : '#50a0ff') : '#eee'; c.fillText(q, 128 + Math.cos(a) * 105, 128 + Math.sin(a) * 105); }); }), q = new THREE.Mesh(new THREE.PlaneGeometry(rr, rr), m); q.position.set(x, -0.02, 0.0012); con.add(q); };
  ring(-0.07, ['0', '1', '2', '3'], 0.074); ring(0.07, ['●', '·', '·', '·', '●'], 0.074);
  btn('hazard', 0, -0.012, 0.03, 0.026, '△'); btn('dome', 0, -0.044, 0.03, 0.02, 'LAMP');
  btn('tape', -0.05, -0.085, 0.07, 0.022, 'КАССЕТЫ');
  const lighter = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.016, 18).rotateX(Math.PI / 2), CHROME); lighter.position.set(0.055, -0.085, 0.006); con.add(lighter); hot('lighter', lighter, 0.006);
  // фары слева, ключ справа от руля
  const lk = new THREE.Group(); lk.position.set(-0.655, 0.755, -0.505); lk.rotation.x = -0.22; g.add(lk); const kLight = knob('lights', 0, 0, 0.02, lk);
  const key = new THREE.Group(); key.position.set(-0.262, 0.775, -0.425); key.rotation.set(-0.35, 0.25, 0); g.add(key); const kb = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.034, 0.006), BLACK); kb.position.z = 0.03; key.add(kb, new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 18).rotateX(Math.PI / 2), CHROME)); add(0.004, 0.05, 0.004, 0, -0.04, 0.03, CHROME, key); hot('key', kb, 0.012);
  // тоннель, рычаг, ручник
  add(0.22, 0.3, 1.1, 0, 0.32, 0.06, mDoor); const sh1 = new THREE.Group(); sh1.position.set(0, 0.47, -0.2); g.add(sh1); const boot = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.09, 4), leather); boot.position.y = 0.04; boot.rotation.y = Math.PI / 4; const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 8), CHROME); st.position.y = 0.1; const kn = new THREE.Mesh(new THREE.SphereGeometry(0.024, 18, 14), leather); kn.position.y = 0.19; sh1.add(boot, st, kn); hot('gear', kn, 0.01);
  const hb = new THREE.Group(); hb.position.set(0.055, 0.48, 0.2); g.add(hb); const hbm = add(0.028, 0.03, 0.22, 0, 0.01, -0.11, leather, hb); hot('hand', hbm, 0.008);
  const phone = add(0.066, 0.004, 0.125, -0.052, 0.475, 0.02, std(0x08090b, 0.2)); const ps = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.09).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a3550 })); ps.position.y = 0.003; phone.add(ps); hot('phone', phone, 0.01);

  // --- кузов изнутри
  const A = (sx, k) => V(sx * lerp(WS.b, WS.t, k) + sx * 0.03, lerp(WS.p0.y, WS.p1.y, k), lerp(WS.p0.z, WS.p1.z, k));
  const wag = spec.body !== 'sedan', zb = wag ? 1.9 : 1.05;
  for (const sx of [-1, 1]) {
    g.add(beam(A(sx, -0.03), A(sx, 1.03), 0.052, 0.06, mRoof)); g.add(beam(V(sx * 0.77, 0.93, 0.34), V(sx * 0.63, 1.41, 0.34), 0.1, 0.05, mRoof)); g.add(beam(V(sx * 0.75, 0.93, 1.45), V(sx * 0.62, 1.41, 1.0), 0.2, 0.06, mRoof));
    g.add(beam(V(sx * 0.62, 1.4, -0.34), V(sx * 0.62, 1.4, zb), 0.05, 0.05, mRoof));
    add(0.07, 0.62, 2.5, sx * 0.785, 0.62, 0.2, mDoor); add(0.075, 0.03, 2.5, sx * 0.775, 0.93, 0.2, mDash); add(0.07, 0.05, 0.36, sx * 0.735, 0.72, -0.05, mDash); add(0.012, 0.024, 0.09, sx * 0.742, 0.83, -0.24, CHROME); add(0.012, 0.05, 1.0, sx * 0.748, 0.8, -0.05, mTrim);
  }
  const rf = add(1.26, 0.025, zb + 0.34, 0, 1.425, (zb - 0.34) / 2, mRoof); rf.receiveShadow = false; add(1.24, 0.045, 0.06, 0, 1.4, -0.3, mRoof);
  for (const x of [-0.37, 0.37]) { const v = add(0.4, 0.012, 0.15, x, 1.395, -0.23, mRoof); v.rotation.x = 0.18; }
  add(1.6, 0.03, 2.8, 0, 0.17, 0.2, BLACK);
  for (const x of [-0.37, 0.37]) { add(0.48, 0.14, 0.5, x, 0.4, 0.1, mSeat); const b = add(0.46, 0.62, 0.13, x, 0.74, 0.45, mSeat); b.rotation.x = 0.24; if (x < 0) b.visible = true; const h = add(0.25, 0.16, 0.09, x, 1.13, 0.545, mSeat); h.rotation.x = 0.15; }
  add(1.4, 0.16, 0.5, 0, 0.42, 1.02, mSeat); add(1.4, 0.55, 0.14, 0, 0.72, 1.3, mSeat).rotation.x = 0.25; add(1.45, 0.03, 0.4, 0, 0.93, 1.5, mDoor);
  const dl = add(0.1, 0.012, 0.05, 0, 1.408, -0.12, new THREE.MeshStandardMaterial({ color: 0xddd6c4, emissive: 0xffd9a0, emissiveIntensity: 0 }));
  // --- зеркало и ёлочка
  const mir = new THREE.Group(); mir.position.set(0.0, 1.318, -0.3); mir.lookAt(EYE.clone().lerp(V(0, 1.2, 1.4), 0.42)); g.add(mir);
  const rt = new THREE.WebGLRenderTarget(512, 144); rt.texture.colorSpace = THREE.NoColorSpace; add(0.25, 0.074, 0.02, 0, 0, -0.012, BLACK, mir);
  const mp = new THREE.Mesh(new THREE.PlaneGeometry(0.236, 0.062), new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xb8bcc4 })); mp.scale.x = -1; mp.material.side = THREE.DoubleSide; mir.add(mp); g.add(beam(V(0, 1.33, -0.31), V(0, 1.405, -0.29), 0.012, 0.012, BLACK));
  const tree = new THREE.Group(); tree.position.set(0.0, 1.28, -0.31); g.add(tree); const ts = new THREE.Shape(); ts.moveTo(0, 0); for (const [x, y] of [[0.016, -0.026], [0.009, -0.026], [0.022, -0.048], [0.012, -0.048], [0.028, -0.072], [0.006, -0.072], [0.006, -0.082]]) ts.lineTo(x, y); for (const [x, y] of [[0.006, -0.082], [0.006, -0.072], [0.028, -0.072], [0.012, -0.048], [0.022, -0.048], [0.009, -0.026], [0.016, -0.026]]) ts.lineTo(-x, y);
  const tm = new THREE.Mesh(new THREE.ShapeGeometry(ts).translate(0, -0.03, 0), new THREE.MeshLambertMaterial({ color: 0x2f7d3a, side: THREE.DoubleSide })); tree.add(tm, beam(V(0, 0, 0), V(0, -0.03, 0), 0.0012, 0.0012, BLACK)); hot('tree', tm, 0.01);

  // --- стёкла
  const sc = document.createElement('canvas'); sc.width = TW; sc.height = TH; const sg = sc.getContext('2d'), sTex = new THREE.CanvasTexture(sc);
  const U = { uSnow: { value: sTex }, uFog: { value: 0 }, uFrost: { value: 0 }, uAmb: { value: new THREE.Color() }, uGlare: { value: new THREE.Color() }, uIn: { value: new THREE.Color() } };
  const gm = (side) => new THREE.ShaderMaterial({ uniforms: { ...U, uSide: { value: side } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: GLASS_FS });
  const wsG = new THREE.Group(), up = WS.p1.clone().sub(WS.p0).normalize(), nz = V(1, 0, 0).cross(up); wsG.matrixAutoUpdate = false; wsG.matrix.makeBasis(V(1, 0, 0), up, nz).setPosition(WS.p0); g.add(wsG);
  // uv линейны по локальным координатам, чтобы дворник мешем и дворник на канвасе совпадали
  const wq = quad(V(-WS.b, 0, 0), V(WS.b, 0, 0), V(WS.t, WS.h, 0), V(-WS.t, WS.h, 0), gm(0), 10, 8), wp = wq.geometry.attributes.position, wu = wq.geometry.attributes.uv;
  for (let i = 0; i < wp.count; i++) wu.setXY(i, (wp.getX(i) + WS.b) / (WS.b * 2), wp.getY(i) / WS.h); wq.renderOrder = 10; wsG.add(wq);
  const side = gm(1); for (const sx of [-1, 1]) { const q = quad(V(sx * 0.76, 0.94, -0.92), V(sx * 0.76, 0.94, 0.3), V(sx * 0.63, 1.4, 0.3), V(sx * 0.63, 1.4, -0.3), side, 4, 4); q.renderOrder = 10; g.add(q); }
  const piv = [-0.42, 0.13], LEN = 0.6, blades = piv.map((x) => { const p = new THREE.Group(); p.position.set(x, -0.012, -0.012); const m = new THREE.Mesh(new THREE.BoxGeometry(LEN, 0.013, 0.008).translate(LEN / 2, 0, 0), BLACK); p.add(m); wsG.add(p); return p; });

  // свет в салоне
  const pl = new THREE.PointLight(glow, 0, 1.3, 1.6); pl.position.set(-0.3, 0.93, -0.36); const dome = new THREE.PointLight(0xffd9a6, 0, 2.4, 1.5); dome.position.set(0, 1.33, -0.05); g.add(pl, dome);

  const C = { g, items, rt, tree, wheel, phone, uGlass: U, wipePhase: 0, wa: 0, sw: [0, 0, 0, 0], key: '' };
  const angle = (D1, t) => -lerp(D1[3], D1[4], clamp(t, -0.02, 1.03)) * Math.PI / 180;
  C.fillSnow = () => { sg.clearRect(0, 0, TW, TH); sg.fillStyle = 'rgba(255,255,255,.9)'; sg.fillRect(0, 0, TW, TH); sTex.needsUpdate = true; };
  C.wipeAll = () => { sg.clearRect(0, 0, TW, TH); sTex.needsUpdate = true; };
  const disp = { rpm: 0, sp: 0, fu: 0, te: 0 };
  /** Обновление всего видимого в салоне по состоянию машины. */
  C.update = (car, env, dt) => {
    const on = car.ign > 0 && car.power, bl = car.lights > 0 && car.power ? clamp(car.battery * 3, 0.15, 1) * (car.cranking ? 0.35 : 1) : 0;
    for (const m of back) m.emissiveIntensity = damp(m.emissiveIntensity, bl * 1.15 * m.userData.k, 10, dt);
    nm.emissiveIntensity = damp(nm.emissiveIntensity, bl * 1.9 + 0.06, 10, dt); pl.intensity = damp(pl.intensity, bl * 0.17, 10, dt); dome.intensity = damp(dome.intensity, car.dome && car.power ? 0.42 : 0, 9, dt); dl.material.emissiveIntensity = dome.intensity * 4;
    disp.rpm = damp(disp.rpm, car.rpm, 14, dt); disp.sp = damp(disp.sp, car.kmh, 9, dt); disp.fu = damp(disp.fu, on ? car.fuel / car.spec.tank : 0, 1.5, dt); disp.te = damp(disp.te, on ? clamp((car.temp - 30) / 100) : 0, 1.5, dt);
    needles.speed.rotation.z = angle(D.speed, disp.sp / car.spec.maxKmh); needles.tach.rotation.z = angle(D.tach, disp.rpm / 7000); needles.fuel.rotation.z = angle(D.fuel, disp.fu); needles.temp.rotation.z = angle(D.temp, disp.te);
    for (const n of Object.values(needles)) n.position.z = 0.005;
    wheel.rotation.z = -car.steer * 6.2; kFan.rotation.z = -(-120 + car.fan * 80) * Math.PI / 180; kHeat.rotation.z = -(-120 + car.heat * 240) * Math.PI / 180; kVol.rotation.z = -2 + 0.4; kLight.rotation.z = -car.lights * 0.8 + 0.8;
    key.rotation.z = -(car.cranking ? 1.6 : car.ign ? 1 : 0); hb.rotation.x = damp(hb.rotation.x, car.hand ? 0.5 : 0.04, 14, dt);
    const gt = car.gear; sh1.rotation.x = damp(sh1.rotation.x, gt === 1 ? 0 : gt === 0 || gt % 2 ? 0.17 : -0.17, 14, dt); sh1.rotation.z = damp(sh1.rotation.z, gt === 1 ? 0 : gt === 0 ? -0.22 : gt < 4 ? 0.14 : gt < 6 ? 0 : -0.14, 14, dt);
    stalkL.rotation.z = car.turn * -0.12; stalkR.rotation.z = car.wiper * 0.05;
    // лампочки перерисовываем только при изменении
    const bk = env.blink, W = [[bk && (car.turn < 0 || car.hazard), '◀', '#38ff5a'], [on && (!car.running || car.beltBroken), '▭⁺', '#ff3020'], [on && (!car.running || car.oil < 0.18), 'OIL', '#ff3020'], [on && car.hand, '(P)', '#ff3020'], [on && car.high && car.lights === 2, '≡D', '#4a8cff'], [on && (car.health < 0.55 || (car.faults.has('misfire') && car.running) || !car.running), '⚙', '#ffa020'], [on && car.fuel < car.spec.tank * 0.1, '⛽', '#ffa020'], [on && car.temp > 112, '♨', '#ff3020'], [bk && (car.turn > 0 || car.hazard), '▶', '#38ff5a']];
    const kk = W.map((w) => +!!w[0]).join('') + Math.floor(car.odo); if (kk !== C.key) { C.key = kk; const c = warn.g; c.clearRect(0, 0, 1024, 128); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 64px "Helvetica Neue", Arial'; W.forEach((w, i) => { if (w[0]) { c.fillStyle = w[2]; c.fillText(w[1], 60 + i * 113, 66, 105); } }); warn.needsUpdate = true; const q = odo.g; q.fillStyle = '#0a0a0a'; q.fillRect(0, 0, 256, 48); q.fillStyle = '#cfcabd'; q.font = '600 36px Menlo, monospace'; q.textAlign = 'center'; q.fillText(String(Math.floor(car.odo)).padStart(6, '0'), 128, 37); odo.needsUpdate = true; }
    const lt = on ? env.lcd : ''; if (lt !== C.lt) { C.lt = lt; const c = lcd.g; c.fillStyle = '#0d0704'; c.fillRect(0, 0, 512, 128); if (lt) { c.fillStyle = K.glow; c.font = '700 64px Menlo, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(lt, 256, 68, 480); } lcd.needsUpdate = true; } lcdM.color.setScalar(on ? (env.night ? 1.1 : 2) : 0.6);
    // ёлочка — маятник
    const S = C.sw; S[2] += (-S[0] * 95 - S[2] * 1.3 + car.ay * 6 + (Math.random() - 0.5) * car.kmh * 0.12) * dt; S[3] += (-S[1] * 95 - S[3] * 1.3 - car.ax * 6) * dt; S[0] += S[2] * dt; S[1] += S[3] * dt; tree.rotation.z = -clamp(S[0], -1, 1); tree.rotation.x = clamp(-S[1], -1, 1); tree.rotation.y = S[0] * 2 + 0.4;
    // --- снег на стекле и дворники
    const hit = env.snow * (0.4 + Math.min(1.6, car.kmh / 45)) * (env.wild || 1), warm = car.cabin > 6 ? 0.55 : 1; C.acc = (C.acc || 0) + hit * dt * 260; let dirty = false;
    if (C.acc > 1) { const n = Math.min(60, C.acc | 0); C.acc -= C.acc | 0; dirty = true; for (let i = 0; i < n; i++) { const R = 0.8 + Math.random() * 2.6; sg.fillStyle = `rgba(255,255,255,${(0.2 + Math.random() * 0.4) * warm})`; sg.beginPath(); sg.ellipse(Math.random() * TW, Math.random() * TH, R, R * (1 + car.kmh / 70), 0, 0, 7); sg.fill(); } }
    if (car.running && car.cabin > 4 && Math.random() < dt * 5) { sg.globalCompositeOperation = 'destination-out'; sg.fillStyle = `rgba(0,0,0,${0.03 * clamp(car.cabin / 20)})`; sg.fillRect(0, 0, TW, TH); sg.globalCompositeOperation = 'source-over'; dirty = true; }
    const moving = (car.wiper && on) || C.wipePhase > 0.001; C.wiped = false;
    if (moving) {
      const sp = [0, 0.5, 0.85, 1.35][car.wiper] || 0.85, o = C.wa; C.wipePhase += dt * sp; if (car.wiper === 1 && C.wipePhase >= 1) { C.pause = (C.pause || 0) + dt; C.wipePhase = 1; if (C.pause > 1.6) { C.pause = 0; C.wipePhase = 0; } } else if (C.wipePhase >= 1) { C.wipePhase = car.wiper ? C.wipePhase - 1 : 0; C.wiped = true; }
      C.wa = (0.5 - 0.5 * Math.cos(C.wipePhase * Math.PI * 2)) * 1.72;
      const worn = car.faults.has('wipers'); sg.globalCompositeOperation = 'destination-out';
      for (const x of piv) { const X = (x + WS.b) * PX, Y = TH + 0.012 * PX, a0 = Math.min(o, C.wa) - 0.03, a1 = Math.max(o, C.wa) + 0.03; const arc = (r0, r1, al) => { sg.fillStyle = `rgba(0,0,0,${al})`; sg.beginPath(); sg.arc(X, Y, r1 * PX, -a1, -a0); sg.arc(X, Y, r0 * PX, -a0, -a1, true); sg.fill(); }; if (worn) for (let i = 0; i < 9; i++) arc(0.06 + i * 0.06, 0.06 + i * 0.06 + (i % 3 ? 0.052 : 0.03), i % 3 ? 0.85 : 0.35); else arc(0.05, LEN, 0.97); }
      sg.globalCompositeOperation = 'source-over'; dirty = true;
    }
    blades.forEach((b) => { b.rotation.z = C.wa; }); if (dirty) sTex.needsUpdate = true;
    U.uFog.value = car.fog; U.uFrost.value = car.frost; U.uAmb.value.copy(env.amb); U.uGlare.value.copy(env.glare); U.uIn.value.copy(glow).multiplyScalar(bl * 0.025 + dome.intensity * 0.12);
  };
  C.dispose = () => { rt.dispose(); g.traverse((o) => { o.geometry?.dispose(); }); };
  return C;
}
