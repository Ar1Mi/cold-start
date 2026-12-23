// Мир: дорога, снег, леса, посёлки, погода. Чанки строятся вокруг игрока.
import * as THREE from 'three';
import { clamp, lerp, smooth, rng, noise2 } from './util.js';
import * as R from './road.js';

const CH = 120, AHEAD = 7, BEHIND = 3;
const COLS = [-200, -150, -112, -84, -64, -48, -36, -27, -20, -15, -11.5, -9, -7.6, -6.4, -5.4, -4.6, -3.8, 3.8, 4.6, 5.4, 6.4, 7.6, 9, 11.5, 15, 20, 27, 36, 48, 64, 84, 112, 150, 200];

export function canvasTex(w, h, draw, opt = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opt.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opt.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.g = g; t.c = c;
  return t;
}
/** Склейка геометрий с покраской: [[geom, color], ...] */
export function merge(parts) {
  const pos = [], nor = [], col = [], uv = [];
  for (const [g0, color] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, c = new THREE.Color(color);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const own = g.attributes.color;
      if (own) col.push(own.getX(i), own.getY(i), own.getZ(i)); else col.push(c.r, c.g, c.b);
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return o;
}
const box = (w, h, d, x = 0, y = 0, z = 0, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); return g.translate(x, y, z); };

function pineGeo(seed) {
  const r = rng(seed), parts = [[new THREE.CylinderGeometry(0.1, 0.2, 1.6, 5).translate(0, 0.8, 0), 0x2a211b]];
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), rad = lerp(2.1, 0.45, t) * (0.9 + r() * 0.2), h = lerp(2.3, 1.5, t), y = 1.0 + t * 6.6;
    const g = new THREE.ConeGeometry(rad, h, 9, 1, true).toNonIndexed(), p = g.attributes.position, col = [];
    for (let k = 0; k < p.count; k++) {
      const top = p.getY(k) > 0, a = Math.atan2(p.getZ(k), p.getX(k));
      const j = 1 + 0.24 * Math.sin(a * 4.5 * 2 + i * 2) + 0.1 * Math.sin(a * 3 + i);
      if (!top) { p.setX(k, p.getX(k) * j); p.setZ(k, p.getZ(k) * j); p.setY(k, p.getY(k) - 0.2 * j); }
      const s = top ? 0.05 : 0.42 + 0.3 * Math.sin(a * 9 + i * 2);
      const c = new THREE.Color(0x16241d).lerp(new THREE.Color(0xb9c4d0), clamp(s));
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.translate((r() - 0.5) * 0.15, y + h / 2, (r() - 0.5) * 0.15); g.computeVertexNormals();
    parts.push([g, 0]);
  }
  return merge(parts);
}
function bareTex() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(9);
    const br = (x, y, a, len, wd) => {
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      g.strokeStyle = wd > 5 ? '#8d8a86' : '#4b443f'; g.lineWidth = wd; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
      if (wd > 5) { g.fillStyle = '#26221f'; for (let i = 0; i < 3; i++) g.fillRect(x + (x2 - x) * r() - wd / 2, y + (y2 - y) * r(), wd * (0.3 + r() * 0.5), 3); }
      if (len < 9) return;
      const n = wd > 5 ? 3 : 2 + (r() > 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) br(x2, y2, a + (r() - 0.5) * 1.35 + (a < -1.57 ? 0.06 : -0.06), len * (0.62 + r() * 0.24), wd * 0.6);
    };
    br(w / 2, h, -Math.PI / 2, 110, 13);
  });
}
/** Окна панельных домов: диффузная и светящаяся карта. */
function windowTex(cols, rows, seed, wall, panel) {
  const r = rng(seed), lit = [];
  for (let i = 0; i < cols * rows; i++) lit.push(r() < 0.36 ? ['#ffca7a', '#ffb45a', '#ffe0a8', '#bcd2ff'][Math.floor(r() * 3.25)] : null);
  const draw = (em) => (g, w, h) => {
    g.fillStyle = em ? '#000' : wall; g.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    if (!em) for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(r() * w, r() * h, r() * 14, r() * 5); }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const X = x * cw, Y = y * ch, l = lit[y * cols + x];
      if (!em && panel) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(X, Y, cw, ch); }
      const wx = X + cw * 0.24, wy = Y + ch * 0.24, ww = cw * 0.52, wh = ch * 0.5;
      if (em) {
        if (!l) continue;
        const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, l); gr.addColorStop(1, '#7a4a20'); g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
        g.fillStyle = 'rgba(60,25,10,.55)'; if ((x * 7 + y * 3) % 3) { g.fillRect(wx, wy, ww * 0.2, wh); g.fillRect(wx + ww * 0.8, wy, ww * 0.2, wh); }
        g.fillStyle = '#000';
      } else {
        g.fillStyle = '#d6d6d2'; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6); g.fillStyle = '#141a22'; g.fillRect(wx, wy, ww, wh); g.fillStyle = '#d6d6d2';
      }
      g.fillRect(wx + ww * 0.48, wy, Math.max(2, ww * 0.05), wh);
      if (!em) { g.fillStyle = '#eef2f6'; g.fillRect(wx - 5, wy + wh + 3, ww + 10, 4); }
    }
  };
  return { map: canvasTex(cols * 48, rows * 48, draw(false)), em: canvasTex(cols * 48, rows * 48, draw(true)) };
}

const ROAD_VERT = `attribute float aIce; varying float vIce; varying vec2 vRd;\n`;
const ROAD_FRAG = `
varying float vIce; varying vec2 vRd; uniform float uSnow, uTime, uWind; float gIce; float gSnow;
float h21(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
`;
const ROAD_COLOR = `
{
  float d=vRd.x, s=vRd.y; float a=abs(d);
  float n=vn(vec2(d*1.3,s*.22)), n2=vn(vec2(d*5.,s*1.7)), n3=vn(vec2(d*19.,s*17.));
  float tr=min(abs(a-1.05),abs(a-2.55));
  float cover=smoothstep(.12,.62,tr+n*.55-.28+uSnow*.75+smoothstep(2.9,3.7,a)*.7);
  cover=clamp(cover*(.72+.4*n2)+uSnow*.25,0.,1.);
  float ice=vIce*smoothstep(.25,.6,vn(vec2(d*.5,s*.09))+.25);
  cover*=1.-ice*.55;
  vec3 asph=vec3(.052,.054,.06)*(.7+.6*n3)+.012*n;
  float dash=step(.5,fract(s/12.))*step(a,.07)+step(abs(a-3.45),.06);
  asph=mix(asph,vec3(.5),dash*(.55+.4*n2));
  vec3 snow=vec3(.66,.70,.77)*(.8+.16*n2+.1*n3)*mix(.72,1.,smoothstep(.05,.5,tr));
  vec3 col=mix(asph,snow,cover);
  col=mix(col,vec3(.12,.16,.2)+.05*n,ice*.75);
  float dr=vn(vec2(d*.55-uTime*uWind*.5+s*.12,s*.06))*vn(vec2(d*2.2-uTime*uWind*2.1+s*.5,s*.35));
  col=mix(col,vec3(.72,.76,.82),smoothstep(.28,.62,dr)*clamp(uWind*.14,0.,.75));
  diffuseColor.rgb=col; gIce=ice; gSnow=cover;
}`;

export class World {
  constructor(scene, quality) {
    this.scene = scene; this.q = quality;
    this.group = new THREE.Group(); scene.add(this.group);
    this.chunks = new Map(); this.queue = [];
    this.weather = { snow: 0.3, storm: 0.1, cover: 0.2, wind: 1.5, clear: 0 };
    this.time = 0; this.hour = 15.6; this.night = 0;
    this.uRoad = { uSnow: { value: 0.2 }, uTime: { value: 0 }, uWind: { value: 2 } };
    this.materials(); this.sky(); this.lights(); this.flakes();
  }
  materials() {
    const L = (o) => new THREE.MeshLambertMaterial(o);
    this.mRoad = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
    this.mRoad.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uRoad);
      s.vertexShader = ROAD_VERT + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvIce=aIce; vRd=uv;');
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n');
      s.fragmentShader = ROAD_FRAG + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>' + ROAD_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.62,.95,gSnow), .16, gIce);');
    };
    const sp = canvasTex(256, 256, (g, w, h) => {
      const im = g.createImageData(w, h), r = rng(4);
      for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0; const v = 224 + noise2(x / 9, y / 9) * 16 + (r() > 0.996 ? 30 : r() * 9); im.data.set([v - 5, v - 1, v + 4, 255], i * 4); }
      g.putImageData(im, 0, 0);
    }, { repeat: true });
    this.mSnow = L({ map: sp, vertexColors: true });
    this.mVert = L({ vertexColors: true });
    this.mBare = L({ map: bareTex(), alphaTest: 0.35, side: THREE.DoubleSide });
    this.gPine = [pineGeo(1), pineGeo(2)];
    const bp = new THREE.PlaneGeometry(6.5, 8).translate(0, 3.9, 0);
    this.gBare = merge([[bp.clone(), 0xffffff], [bp.clone().rotateY(Math.PI / 2), 0xffffff]]);
    this.gBush = merge([[new THREE.IcosahedronGeometry(1, 1).scale(1, 0.6, 1), 0xb4c0cd]]);
    this.gPost = merge([[box(0.11, 0.95, 0.05, 0, 0.47), 0xdddddd], [box(0.115, 0.2, 0.055, 0, 0.8), 0x141414]]);
    this.gRefl = box(0.06, 0.11, 0.07, 0, 0.81);
    this.mRefl = new THREE.MeshBasicMaterial({ color: 0xff3a12 });
    this.gPole = merge([[new THREE.CylinderGeometry(0.1, 0.15, 8.4, 6).translate(0, 4.2, 0), 0x3b3028], [box(1.7, 0.1, 0.1, 0, 7.7), 0x3b3028], [box(1.7, 0.05, 0.12, 0, 7.78), 0xc7d0da]]);
    this.gLamp = merge([[new THREE.CylinderGeometry(0.07, 0.12, 7.4, 6).translate(0, 3.7, 0), 0x565a5e], [box(1.9, 0.07, 0.07, -0.9, 7.4), 0x565a5e], [box(0.62, 0.13, 0.24, -1.8, 7.36), 0x44474a], [box(0.6, 0.05, 0.22, -1.8, 7.46), 0xd0d8e0]]);
    const glow = canvasTex(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.12, 'rgba(255,255,255,.55)'); q.addColorStop(0.4, 'rgba(255,255,255,.12)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });
    this.glow = glow;
    this.mGlow = new THREE.SpriteMaterial({ map: glow, color: 0xffa040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.mPool = new THREE.MeshBasicMaterial({ map: glow, color: 0xff8a2a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.gPool = new THREE.PlaneGeometry(19, 19).rotateX(-Math.PI / 2).translate(-1.8, 0.09, 0);
    this.mWire = new THREE.LineBasicMaterial({ color: 0x15171a });
    this.em = []; // материалы, светящиеся только в темноте
    const lit = (t, k = 1) => { const m = L({ map: t.map, emissiveMap: t.em, emissive: 0xffffff }); m.userData.k = k; this.em.push(m); return m; };
    this.mBlocks = [windowTex(12, 5, 3, '#8b8f92', true), windowTex(9, 9, 5, '#a39a8c', true), windowTex(6, 5, 8, '#7e8b91', true)].map((t) => lit(t, 0.9));
    this.mHouse = [windowTex(3, 1, 2, '#6d5038'), windowTex(3, 1, 4, '#8d8a62'), windowTex(3, 1, 6, '#566a72')].map((t) => lit(t, 1.1));
    this.mRoof = L({ color: 0xc3ccd6 }); this.mWall = L({ color: 0x6a6d70 });
    this.mSide = L({ map: canvasTex(256, 256, (g) => { const r = rng(21); g.fillStyle = '#a5a39c'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) { const v = 150 + r() * 26; g.fillStyle = `rgb(${v},${v - 2},${v - 9})`; g.fillRect(x * 86 + 1, y * 52 + 1, 83, 49); } for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(60,55,50,.07)'; g.fillRect(r() * 256, r() * 200, 2 + r() * 6, 30 + r() * 90); } }) });
    this.mDoor = L({ color: 0x4a3426 });
  }
  sky() {
    this.uSky = { uHor: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uStars: { value: 0 }, uMoon: { value: new THREE.Vector3(-0.45, 0.42, -0.78).normalize() } };
    this.skyM = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), new THREE.ShaderMaterial({
      uniforms: this.uSky, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 v; uniform vec3 uHor,uTop,uGlow,uMoon; uniform float uStars;
        float h(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){ vec3 n=normalize(v); float y=max(n.y,0.);
          vec3 c=mix(uHor,uTop,1.-exp(-y*4.5));
          c+=uGlow*exp(-y*7.)*pow(max(0.,dot(normalize(vec3(n.x,0.,n.z)),normalize(vec3(-.8,0.,.6)))),3.);
          vec3 g=floor(n*230.); float st=step(.9972,h(g)); vec3 f=fract(n*230.)-.5; c+=uStars*st*smoothstep(.45,.0,length(f))*h(g+3.)*1.3*smoothstep(.02,.25,y);
          float m=dot(n,uMoon); c+=uStars*(smoothstep(.99955,.9997,m)*vec3(1.6,1.6,1.45)+pow(max(m,0.),350.)*.16);
          gl_FragColor=vec4(c,1.); }`,
    }));
    this.skyM.renderOrder = -10; this.skyM.frustumCulled = false; this.scene.add(this.skyM);
    this.scene.fog = new THREE.FogExp2(0x8899aa, 0.003);
  }
  lights() {
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.position.set(-0.5, 0.7, -0.6);
    this.scene.add(this.hemi, this.sun);
    // три настоящих источника переезжают к ближайшим фонарям
    this.lamps = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff9a3c, 0, 34, 1.7); this.scene.add(l); return l; });
  }
  flakes() {
    const N = this.q === 'low' ? 4500 : 11000, B = 46, r = rng(3);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) a[i] = r();
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    this.uFl = {
      uOff: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uRot: { value: new THREE.Matrix4() }, uAmt: { value: 0.5 }, uT: { value: 0 },
      uAmb: { value: new THREE.Color() }, uHead: { value: 0 }, uCar: { value: new THREE.Matrix4() }, uInv: { value: new THREE.Matrix4() }, uAsp: { value: 1.7 },
      uLamp: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }, uLampI: { value: 0 },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uFl, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aP; uniform vec3 uOff,uVel,uAmb,uLamp[3]; uniform mat4 uRot,uCar; uniform float uAmt,uT,uHead,uAsp,uLampI; varying vec3 vC; varying vec2 vU; varying float vA;
        void main(){
          float B=${B.toFixed(1)}; vec3 p=mod(aP.xyz*B+uOff+vec3(sin(uT*1.3+aP.w*40.),sin(uT+aP.w*70.)*.4,cos(uT*1.1+aP.w*55.))*.35,B)-B*.5;
          vec3 w=p; vec3 q=p-uVel*.016*.75;
          vec4 a=projectionMatrix*uRot*vec4(p,1.), b=projectionMatrix*uRot*vec4(q,1.);
          vec3 c=(uCar*vec4(w,1.)).xyz; // координаты относительно машины
          bool inside=abs(c.x)<.86&&c.y<1.5&&c.y>.0&&c.z>-1.05&&c.z<2.3;
          float dist=length(p);
          if(aP.w>uAmt||a.w<.15||b.w<.15||inside||dist>B*.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
          vec2 sa=a.xy/a.w,sb=b.xy/b.w; vec2 dir=(sb-sa)*vec2(uAsp,1.); float l=length(dir); dir=l>1e-5?dir/l:vec2(0.,1.);
          float sz=(.011+.014*fract(aP.w*91.)); vec4 o=mix(a,b,position.y); float rad=max(sz/o.w*1.6,.0011);
          vec2 nrm=vec2(-dir.y,dir.x); vec2 off=(nrm*position.x+dir*(position.y*2.-1.))*rad; off.x/=uAsp;
          gl_Position=vec4((o.xy/o.w+off)*o.w,o.zw);
          float along=-c.z-2.; float cone=smoothstep(.62,.05,abs(c.x)/max(along*1.,.6))*smoothstep(0.,1.5,along)*smoothstep(2.6,.4,abs(c.y-.7)/max(along*.16,.5));
          vec3 hl=vec3(1.,.86,.62)*uHead*cone*7./(1.+along*along*.035);
          vec3 ll=vec3(0.); for(int i=0;i<3;i++){ vec3 e=p-uLamp[i]; ll+=vec3(1.,.55,.2)*uLampI*2.2/(1.+dot(e,e)*.09); }
          vC=uAmb+hl+ll; vU=vec2(position.x,position.y*2.-1.);
          vA=smoothstep(B*.5,B*.3,dist)*smoothstep(.2,1.2,dist)*clamp(rad*0.+1.2/(1.+l*9.),.22,1.);
        }`,
      fragmentShader: 'varying vec3 vC; varying vec2 vU; varying float vA; void main(){ float a=smoothstep(1.,.2,abs(vU.x))*smoothstep(1.,.5,abs(vU.y)); gl_FragColor=vec4(vC,a*vA*.85); }',
    });
    this.fl = new THREE.Mesh(g, m); this.fl.frustumCulled = false; this.fl.renderOrder = 5; this.scene.add(this.fl); this.B = B;
    this.fall = new THREE.Vector3();
  }

  y(s, d) { return R.ground(s, d); }
  put(o, s, d, ry = 0, dy = 0, base) { const p = R.at(s, d); o.position.set(p.x - base.x, R.ground(s, d) + dy, p.z - base.z); o.rotation.y = -p.h + ry; return o; }

  buildChunk(i) {
    const s0 = i * CH, g = new THREE.Group(), base = R.at(s0), r = rng(i + 5000);
    g.position.set(base.x, 0, base.z);
    const ck = { g, trees: [], lamps: [], solids: [], own: [] };
    const own = (geo) => { ck.own.push(geo); return geo; };
    // --- рельеф
    const rows = 24, nc = COLS.length, pos = [], uv = [], col = [], idx = [];
    for (let a = 0; a <= rows; a++) for (let c = 0; c < nc; c++) {
      const s = s0 + (a / rows) * CH, d = COLS[c], p = R.at(s, d);
      const inner = Math.abs(d) <= 3.81;
      pos.push(p.x - base.x, R.ground(s, d) - (inner ? 0.05 : 0), p.z - base.z); uv.push(p.x / 6 % 1000, p.z / 6 % 1000);
      const f = R.flatness(s, d), v = lerp(1, 0.72, f) * (Math.abs(d) < 5.5 ? 0.86 : 1); col.push(v, v, v * 1.01);
    }
    for (let a = 0; a < rows; a++) for (let c = 0; c < nc - 1; c++) { const k = a * nc + c; idx.push(k, k + 1, k + nc, k + 1, k + nc + 1, k + nc); }
    const tg = own(new THREE.BufferGeometry());
    tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    tg.setIndex(idx); tg.computeVertexNormals();
    const tm = new THREE.Mesh(tg, this.mSnow); tm.receiveShadow = true; g.add(tm);
    // --- полотно
    const rp = [], ru = [], ri = [], rx = [], rc = [-3.9, -1.9, 0, 1.9, 3.9], rr = 30;
    for (let a = 0; a <= rr; a++) for (const d of rc) { const s = s0 + (a / rr) * CH, p = R.at(s, d); rp.push(p.x - base.x, R.elevation(s) + 0.01, p.z - base.z); ru.push(d, s); ri.push(R.ice(s)); }
    for (let a = 0; a < rr; a++) for (let c = 0; c < 4; c++) { const k = a * 5 + c; rx.push(k, k + 1, k + 5, k + 1, k + 6, k + 5); }
    const rg = own(new THREE.BufferGeometry());
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); rg.setAttribute('aIce', new THREE.Float32BufferAttribute(ri, 1)); rg.setIndex(rx); rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, this.mRoad); rm.receiveShadow = true; g.add(rm);

    // --- деревья
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), Sc = new THREE.Vector3();
    const lists = [[], [], [], []];
    const tries = this.q === 'low' ? 330 : 620;
    for (let k = 0; k < tries; k++) {
      const s = s0 + r() * CH, side = r() < 0.5 ? -1 : 1, t = r(), d = side * (10 + t * t * 175 + r() * 6), a = Math.abs(d);
      let den = R.forest(s); if (den < 0.05) den = a > 95 ? 0.85 : 0.035;
      const town = R.townAt(s); if (town) den = town.big ? (a > 100 ? 0.4 : 0.05) : a > 75 ? 0.7 : 0.07;
      if (r() > den || R.flatness(s, d) > 0.02) continue;
      if (Math.abs(s - 7800) < 170 && d > 0) continue; // открытый вид на озеро
      const p = R.at(s, d), bare = town ? r() < 0.8 : r() < 0.24, sc = bare ? 0.8 + r() * 0.7 : 0.75 + r() * 1.0;
      M.compose(P.set(p.x - base.x, R.ground(s, d) - 0.15, p.z - base.z), Q.setFromAxisAngle(UP, r() * 6.3), Sc.set(sc, sc * (0.9 + r() * 0.35), sc));
      lists[bare ? 2 : r() < 0.5 ? 0 : 1].push(M.clone());
      if (a < 40) ck.trees.push([p.x, p.z, 0.35 * sc]);
    }
    for (let k = 0; k < 26; k++) { const s = s0 + r() * CH, d = (r() < 0.5 ? -1 : 1) * (8.5 + r() * 40); if (R.flatness(s, d) > 0.02) continue; const p = R.at(s, d), sc = 0.25 + r() * 0.7; M.compose(P.set(p.x - base.x, R.ground(s, d), p.z - base.z), Q.setFromAxisAngle(UP, r() * 6), Sc.set(sc, sc * 0.8, sc)); lists[3].push(M.clone()); }
    [[this.gPine[0], this.mVert], [this.gPine[1], this.mVert], [this.gBare, this.mBare], [this.gBush, this.mVert]].forEach(([geo, mat], n) => this.inst(ck, geo, mat, lists[n], n < 3));

    // --- столбики, столбы с проводами, фонари
    const posts = [], poles = [], lamps = [];
    const frame = (s, d, ry = 0) => { const p = R.at(s, d); return new THREE.Matrix4().compose(new THREE.Vector3(p.x - base.x, R.ground(s, d), p.z - base.z), new THREE.Quaternion().setFromAxisAngle(UP, -p.h + ry), new THREE.Vector3(1, 1, 1)); };
    for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) { const s = s0 + k * 30 + 15; if (R.flatness(s, sd * 5) < 0.02) posts.push(frame(s, sd * 4.7)); }
    this.inst(ck, this.gPost, this.mVert, posts); this.inst(ck, this.gRefl, this.mRefl, posts);
    const town = R.townAt(s0 + 60);
    if (!town?.big) {
      const wp = [];
      for (let k = 0; k < 3; k++) { const s = s0 + k * 40; poles.push(frame(s, -13.5)); for (const o of [-0.75, 0, 0.75]) for (let q = 0; q < 6; q++) for (const e of [q, q + 1]) { const t = e / 6, a = R.at(s, -13.5 + o), b = R.at(s + 40, -13.5 + o); wp.push(lerp(a.x, b.x, t) - base.x, lerp(R.ground(s, -13.5), R.ground(s + 40, -13.5), t) + 7.85 - 1.1 * 4 * t * (1 - t), lerp(a.z, b.z, t) - base.z); } }
      const wg = own(new THREE.BufferGeometry()); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); g.add(new THREE.LineSegments(wg, this.mWire));
      this.inst(ck, this.gPole, this.mVert, poles);
    }
    const addLamp = (s, d, ry) => {
      const m = frame(s, d, ry), v = new THREE.Vector3(-1.8, 7.2, 0).applyMatrix4(m); lamps.push(m);
      const sp = new THREE.Sprite(this.mGlow); sp.position.copy(v); sp.scale.setScalar(5.5); g.add(sp);
      ck.lamps.push(v.clone().add(g.position));
    };
    if (town) for (let k = 0; k < 3; k++) { const s = s0 + 20 + k * 40, sd = k % 2 ? -1 : 1; if (s > town.a && s < town.b) addLamp(s, sd * 6.2, sd > 0 ? 0 : Math.PI); }
    for (const p of R.POIS) if (p.s >= s0 && p.s < s0 + CH) { if (p.kind !== 'rest') { addLamp(p.s - 22, 24, 0); addLamp(p.s + 24, 22, 0); } this.buildPoi(ck, p, base, r); }
    this.inst(ck, this.gLamp, this.mVert, lamps, true); this.inst(ck, this.gPool, this.mPool, lamps);

    if (town) this.buildTown(ck, town, s0, base, r);
    for (const t of R.TOWNS) if (t.a >= s0 && t.a < s0 + CH && t.a > 0) this.sign(ck, t.a - 5, t.name, base, '#f4f4f0', '#111');
    for (let s = Math.ceil(s0 / 2000) * 2000; s < s0 + CH; s += 2000) if (s > 500 && s < R.LENGTH - 900) this.sign(ck, s + 40, `Белая Гура   ${R.kmLeft(s)}`, base, '#14569c', '#fff');
    this.group.add(g); this.chunks.set(i, ck);
    return ck;
  }
  inst(ck, geo, mat, list, shadow) {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x));
    m.castShadow = !!shadow; m.computeBoundingSphere(); ck.g.add(m); (ck.inst ||= []).push(m);
  }
  sign(ck, s, text, base, bg, fg) {
    const w = Math.max(2.2, text.length * 0.21), t = canvasTex(512, 128, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 512, 128); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(8, 8, 496, 112); g.fillStyle = fg; g.font = '600 54px "Helvetica Neue", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 68, 470); });
    const m = new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.1 }), gr = new THREE.Group();
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, w / 4, 0.04), [this.mWall, this.mWall, this.mRoof, this.mWall, m, this.mWall]); p.position.y = 2.3;
    for (const x of [-w / 3, w / 3]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), this.mWall); q.position.set(x, 1.1, -0.05); gr.add(q); }
    gr.add(p); this.put(gr, s, 6.6, -0.12, 0, base); ck.g.add(gr); (ck.tex ||= []).push(t, m);
  }
  block(ck, s, d, w, h, dp, mat, base, ry) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), [this.mSide, this.mSide, this.mRoof, this.mWall, mat, mat]);
    this.put(m, s, d, ry, h / 2 - 0.4, base); m.castShadow = true; ck.g.add(m); ck.own.push(m.geometry);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.35, dp + 0.5), this.mRoof); cap.position.copy(m.position).y += h / 2 + 0.1; cap.rotation.copy(m.rotation); ck.g.add(cap); ck.own.push(cap.geometry);
    const p = R.at(s, d); ck.solids.push({ x: p.x, z: p.z, a: -p.h + ry, w: w / 2, d: dp / 2 });
  }
  house(ck, s, d, base, r) {
    const g = new THREE.Group(), w = 7 + r() * 3, dp = 6, h = 2.8, mat = this.mHouse[Math.floor(r() * 3)];
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), mat); b.position.y = h / 2; b.castShadow = true;
    const sh = new THREE.Shape(); sh.moveTo(-dp / 2 - 0.5, 0); sh.lineTo(dp / 2 + 0.5, 0); sh.lineTo(0, 2.7); sh.closePath();
    const rf = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: w + 0.8, bevelEnabled: false }).translate(0, 0, -(w + 0.8) / 2).rotateY(Math.PI / 2), this.mRoof); rf.position.y = h; rf.castShadow = true;
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 0.6), this.mWall); ch.position.set(w * 0.25, h + 2.1, 0.7);
    g.add(b, rf, ch); const ry = (d > 0 ? -1 : 1) * Math.PI / 2 + (r() - 0.5) * 0.3; this.put(g, s, d, ry, -0.2, base); ck.g.add(g); ck.own.push(b.geometry, rf.geometry, ch.geometry);
    const fl = [], f = Math.sign(d) * (Math.abs(d) - 6.5); // штакетник
    for (let k = -14; k <= 14; k++) { if (Math.abs(k - 8) < 3) continue; const p = R.at(s + k * 0.55, f); fl.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x - base.x, R.ground(s + k * 0.55, f), p.z - base.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -p.h + Math.PI / 2), new THREE.Vector3(1, 1, 1))); }
    this.gFence ||= merge([[box(0.12, 1.15, 0.04, 0, 0.5), 0x4d4034], [box(0.13, 0.07, 0.06, 0, 1.1), 0xccd4dc], [box(0.56, 0.07, 0.03, 0, 0.8), 0x4d4034]]);
    this.inst(ck, this.gFence, this.mVert, fl);
    const p = R.at(s, d); ck.solids.push({ x: p.x, z: p.z, a: -p.h + ry, w: w / 2, d: dp / 2 });
  }
  buildTown(ck, t, s0, base, r) {
    if (t.big) for (let k = 0; k < 2; k++) for (const sd of [-1, 1]) {
      const s = s0 + 30 + k * 60; if (s < t.a || s > t.b) continue;
      const v = Math.floor(r() * 3), d = sd * (sd > 0 ? 50 + r() * 6 : 27 + r() * 9), W = [46, 24, 24][v], H = [14.5, 26, 14.5][v];
      this.block(ck, s, d, W, H, 12, this.mBlocks[v], base, sd * -Math.PI / 2 + (v === 1 ? Math.PI / 2 * (r() < 0.4) : 0));
      // машины жильцов под снегом
      for (let n = 0; n < 2; n++) if (this.parked && r() < 0.75) { const m = this.parked[Math.floor(r() * 3)].clone(), ps = s - 14 + n * 9 + r() * 4, pd = sd * (sd > 0 ? 42.5 : 17); if (sd > 0 && pd < 40) continue; this.put(m, ps, pd, r() < 0.5 ? Math.PI / 2 : -Math.PI / 2, 0, base); m.visible = true; ck.g.add(m); const q = R.at(ps, pd); ck.solids.push({ x: q.x, z: q.z, a: m.rotation.y, w: 0.9, d: 2.4 }); }
      if (r() < 0.8) this.block(ck, s + 20, sd * (88 + r() * 25), 46, 14.5, 12, this.mBlocks[0], base, r() < 0.5 ? 0 : Math.PI / 2);
    } else for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) { const s = s0 + 15 + k * 30; if (s < t.a || s > t.b || r() < 0.18) continue; this.house(ck, s, sd * (17 + r() * 7), base, r); }
  }
  buildPoi(ck, p, base) {
    const g = new THREE.Group(); this.put(g, p.s, 0, 0, 0, base); ck.g.add(g);
    const B = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); ck.own.push(m.geometry); return m; };
    const solid = (x, z, w, d) => { const q = R.at(p.s, 0), c = Math.cos(q.h), s = Math.sin(q.h); ck.solids.push({ x: q.x + x * c - z * s, z: q.z + x * s + z * c, a: -q.h, w: w / 2, d: d / 2 }); };
    const text = (str, w, h, bg, fg, x, y, z, ry = -Math.PI / 2, k = 1.4) => {
      const t = canvasTex(1024, Math.round(1024 * h / w), (c, W, H) => { c.fillStyle = bg; c.fillRect(0, 0, W, H); c.fillStyle = fg; c.font = `800 ${H * 0.62}px "Helvetica Neue", Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(str, W / 2, H * 0.53, W * 0.92); });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(k, k, k) })); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); (ck.tex ||= []).push(t, m.material); ck.own.push(m.geometry);
    };
    this.mShop ||= (() => { const t = canvasTex(1024, 256, (c, W, H) => {
      c.fillStyle = '#2a1a0c'; c.fillRect(0, 0, W, H); const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#ffe2ae'); gr.addColorStop(1, '#c97f3a'); c.fillStyle = gr; c.fillRect(18, 24, W - 36, H - 60);
      const q = rng(6); for (let y = 0; y < 3; y++) for (let x = 0; x < 60; x++) { c.fillStyle = `hsl(${q() * 360},28%,${22 + q() * 24}%)`; c.fillRect(30 + x * 16, 78 + y * 44, 11, 16 + q() * 14); } c.fillStyle = '#3a2a1c'; for (let x = 0; x < 6; x++) c.fillRect(x * 200 + 4, 0, 14, H); }); return new THREE.MeshBasicMaterial({ map: t, color: 0xffffff }); })();
    this.mCafe ||= new THREE.MeshBasicMaterial({ color: 0xffffff, map: canvasTex(1024, 256, (c, W, H) => {
      c.fillStyle = '#24140a'; c.fillRect(0, 0, W, H); const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#8a4a1c'); gr.addColorStop(0.45, '#d08a45'); gr.addColorStop(1, '#6d3a18'); c.fillStyle = gr; c.fillRect(14, 22, W - 28, H - 58);
      for (let i = 0; i < 6; i++) { const x = 105 + i * 163, l = c.createRadialGradient(x, 74, 2, x, 74, 74); l.addColorStop(0, 'rgba(255,240,200,1)'); l.addColorStop(0.2, 'rgba(255,214,140,.7)'); l.addColorStop(1, 'rgba(255,190,100,0)'); c.fillStyle = l; c.fillRect(x - 80, 22, 160, 170); c.fillStyle = '#2a1509'; c.fillRect(x - 1, 22, 2, 38); c.beginPath(); c.moveTo(x - 17, 72); c.lineTo(x + 17, 72); c.lineTo(x + 6, 56); c.lineTo(x - 6, 56); c.fill(); c.fillRect(x - 44, 176, 88, 7); c.fillRect(x - 4, 180, 8, 40); if (i === 1 || i === 4) { c.beginPath(); c.arc(x + 32, 136, 13, 0, 7); c.fill(); c.fillRect(x + 15, 148, 36, 34); } }
      c.fillStyle = 'rgba(130,30,24,.85)'; for (let i = 0; i < 7; i++) { c.fillRect(i * 163 - 2, 22, 26, 170); } c.fillStyle = '#22130a'; for (let i = 0; i < 7; i++) c.fillRect(i * 163 + 6, 0, 10, H); }) });
    if (p.kind === 'fuel' || p.kind === 'cafe') {
      const W = p.kind === 'fuel' ? 15 : 20; // здание окнами к дороге (-x)
      const b = B(9, 4, W, 36, 2, 0, this.mWall); b.material = [this.mWall, p.kind === 'cafe' ? this.mCafe : this.mShop, this.mRoof, this.mWall, this.mWall, this.mWall]; B(9.8, 0.4, W + 0.8, 36, 4.15, 0, this.mRoof); solid(36, 0, 9, W);
      if (p.kind === 'fuel') {
        text('НАФТА', 9, 1.5, '#b3211c', '#fff', 31.3, 4.9, 0);
        B(9, 0.7, 14, 17, 5.6, 0, new THREE.MeshLambertMaterial({ color: 0xb3211c })); B(9.2, 0.25, 14.2, 17, 6.05, 0, this.mRoof);
        const un = new THREE.Mesh(new THREE.PlaneGeometry(8, 13).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe8efff })); un.position.set(17, 5.23, 0); g.add(un);
        for (const z of [-4, 4]) { B(0.4, 5.4, 0.4, 17, 2.7, z, this.mRoof); B(0.6, 1.7, 0.9, 17, 0.95, z * 0.45, new THREE.MeshLambertMaterial({ color: 0xc9382f })); B(1.4, 0.18, 6, 17, 0.09, z * 0.5, this.mWall); }
        solid(17, 0, 1, 9); text('A95  5.49   ДТ  5.12', 4.2, 0.9, '#0b0f14', '#ffb12a', 7.5, 4.4, 24, 0, 1.6); text('НАФТА', 4.2, 1.2, '#b3211c', '#fff', 7.5, 5.5, 24, 0, 1.3); B(0.25, 5, 0.25, 7.5, 2.5, 23.7, this.mWall);
        ck.lamps.push(new THREE.Vector3(...(() => { const q = R.at(p.s, 17); return [q.x, R.ground(p.s, 17) + 5, q.z]; })()));
      } else {
        text('У МАРТЫ', 8, 1.3, '#241208', '#ff8a3c', 31.3, 4.9, 0, -Math.PI / 2, 2.2); text('КАФЕ · 24 ЧАСА', 4.6, 0.8, '#101820', '#7fe0ff', 7.5, 4, 24, 0, 1.6); B(0.2, 4, 0.2, 7.5, 2, 23.8, this.mWall);
      }
    } else if (p.kind === 'rest') {
      B(0.5, 0.06, 1.8, 18, 0.5, 0, this.mWall); B(0.06, 0.5, 1.8, 18.25 - 0.5, 0.75, 0, this.mWall); B(0.4, 0.5, 0.1, 18, 0.25, 0.7, this.mWall); B(0.4, 0.5, 0.1, 18, 0.25, -0.7, this.mWall);
      const lake = new THREE.Mesh(new THREE.CircleGeometry(80, 56).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5d7486, roughness: 0.22, metalness: 0.1 })); lake.position.set(R.LAKE.d, -0.75, 0); lake.scale.set(1, 1, 1.28); g.add(lake);
      text('МЕСТО ОТДЫХА', 2.6, 0.6, '#14569c', '#fff', 7, 2.4, 27, 0, 0.4); B(0.1, 2.4, 0.1, 7, 1.2, 26.9, this.mWall);
    } else if (p.kind === 'home') {
      for (let k = 0; k < 5; k++) { B(5.5, 2.7, 3.5, 31, 1.35, -9 + k * 3.7, this.mWall); const dr = B(0.08, 2.1, 2.7, 28.2, 1.08, -9 + k * 3.7, new THREE.MeshLambertMaterial({ color: [0x3d5c3f, 0x6a3a2c, 0x35506b, 0x57534a, 0x6b5a33][k] })); dr.castShadow = false; }
      B(6, 0.3, 19, 31, 2.85, -1.6, this.mRoof); solid(31, -1.6, 5.6, 18.6);
    }
  }

  /** Подгрузка чанков. all — построить сразу всё (телепорт/загрузка). */
  stream(s, all) {
    const c = Math.floor(s / CH);
    for (const [i, ck] of this.chunks) if (i < c - BEHIND - 1 || i > c + AHEAD + 1) {
      this.group.remove(ck.g); ck.own.forEach((g) => g.dispose()); ck.inst?.forEach((m) => m.dispose()); ck.tex?.forEach((t) => t.dispose()); this.chunks.delete(i);
    }
    for (let k = 0; k <= AHEAD + BEHIND; k++) for (const i of k ? [c + k, c - k] : [c]) {
      if (i > c + AHEAD || i < c - BEHIND || this.chunks.has(i) || i * CH < R.S_MIN - 900 || i * CH > R.S_MAX + 900) continue;
      this.buildChunk(i); if (!all) return;
    }
  }
  /** Столкновение круга с деревьями и зданиями: вектор выталкивания или null. */
  hit(x, z, s, rad) {
    const c = Math.floor(s / CH);
    for (const i of [c - 1, c, c + 1]) {
      const ck = this.chunks.get(i); if (!ck) continue;
      for (const [tx, tz, tr] of ck.trees) { const dx = x - tx, dz = z - tz, q = Math.hypot(dx, dz), m = rad + tr; if (q < m && q > 1e-4) return { x: dx / q, z: dz / q, depth: m - q }; }
      for (const b of ck.solids) {
        const dx = x - b.x, dz = z - b.z, c1 = Math.cos(b.a), s1 = Math.sin(b.a);
        const lx = dx * c1 - dz * s1, lz = dx * s1 + dz * c1, ox = b.w + rad - Math.abs(lx), oz = b.d + rad - Math.abs(lz);
        if (ox > 0 && oz > 0) { const nx = ox < oz ? Math.sign(lx) : 0, nz = ox < oz ? 0 : Math.sign(lz); return { x: nx * c1 + nz * s1, z: -nx * s1 + nz * c1, depth: Math.min(ox, oz) }; }
      }
    }
    return null;
  }

  update(dt, cam, camVel, carInv, head) {
    const w = this.weather, h = this.hour; this.time += dt;
    const e = Math.cos(((h - 12) / 24) * Math.PI * 2) - 0.5, day = smooth(-0.24, 0.2, e), dusk = Math.exp(-((e / 0.11) ** 2)) * (1 - w.storm * 0.8);
    this.night = 1 - day; const st = w.storm;
    const C = (r, g, b) => new THREE.Color(r, g, b);
    const townK = clamp(this.lampNear || 0);
    const hor = C(0.011, 0.016, 0.028).lerp(C(0.42, 0.47, 0.55), day).lerp(C(0.36, 0.23, 0.22), dusk * 0.55).lerp(C(0.03, 0.034, 0.044), st * (1 - day) * 0.8).add(C(0.045, 0.024, 0.008).multiplyScalar(townK * (1 - day) * (0.4 + st)));
    const top = C(0.004, 0.007, 0.018).lerp(C(0.2, 0.27, 0.38), day).lerp(hor, clamp(1 - w.clear) * 0.75);
    this.uSky.uHor.value.copy(hor); this.uSky.uTop.value.copy(top); this.uSky.uGlow.value.setRGB(0.55, 0.2, 0.08).multiplyScalar(dusk * (1 - st)); this.uSky.uStars.value = w.clear * (1 - day);
    this.scene.fog.color.copy(hor); this.scene.fog.density = lerp(lerp(0.0026, 0.0014, w.clear), 0.0135, st);
    this.hemi.color.copy(C(0.1, 0.13, 0.22).lerp(C(0.75, 0.83, 1), day).lerp(C(0.8, 0.6, 0.6), dusk * 0.4)); this.hemi.groundColor.copy(this.hemi.color).multiplyScalar(0.6); this.hemi.intensity = lerp(0.62 + 0.5 * w.clear, 1.75, day);
    this.sun.color.copy(C(0.5, 0.62, 1).lerp(C(1, 0.9, 0.78), day)); this.sun.intensity = lerp(0.1 + 0.55 * w.clear, 0.55, day) * (1 - st * 0.6);
    const on = smooth(0.25, 0.6, 1 - day);
    for (const m of this.em) m.emissiveIntensity = on * m.userData.k;
    this.mGlow.opacity = on * 0.75; this.mPool.opacity = on * 0.3; this.mGlow.visible = this.mPool.visible = on > 0.01;
    this.mRefl.color.setRGB(0.12 + head * 1.6, 0.04 + head * 0.3, 0.01 + head * 0.05);
    this.uRoad.uSnow.value = w.cover; this.uRoad.uTime.value = this.time; this.uRoad.uWind.value = w.wind;
    // ближайшие фонари
    const near = []; for (const ck of this.chunks.values()) for (const l of ck.lamps) near.push([l.distanceToSquared(cam.position), l]);
    near.sort((a, b) => a[0] - b[0]); this.lampNear = near[0] ? 1 - smooth(40, 220, Math.sqrt(near[0][0])) : 0;
    this.lamps.forEach((l, i) => { const n = near[i]; if (n) { l.position.copy(n[1]); l.intensity = on * 85 * (1 - smooth(55, 75, Math.sqrt(n[0]))); } else l.intensity = 0; this.uFl.uLamp.value[i].copy(l.position).sub(cam.position); });
    // снег
    const U = this.uFl; this.fall.set(w.wind * 0.85, -1.1 - st * 1.2, w.wind * 0.35);
    const rel = this.fall.clone().sub(camVel); U.uVel.value.copy(rel);
    this.adv ||= new THREE.Vector3(); this.adv.addScaledVector(this.fall, dt); const B = this.B, md = (v) => ((v % B) + B) % B;
    U.uOff.value.set(md(this.adv.x - cam.position.x), md(this.adv.y - cam.position.y), md(this.adv.z - cam.position.z));
    U.uRot.value.copy(cam.matrixWorldInverse).setPosition(0, 0, 0); U.uAsp.value = cam.aspect; U.uT.value = this.time;
    U.uAmt.value = w.snow; U.uAmb.value.copy(hor).multiplyScalar(1.35).addScalar(0.012); U.uHead.value = head; U.uLampI.value = on;
    U.uCar.value.copy(carInv).multiply(new THREE.Matrix4().makeTranslation(cam.position)); // cam-relative -> car
    this.skyM.position.copy(cam.position);
  }
}
