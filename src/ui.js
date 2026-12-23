// DOM-экраны: меню, диалоги, сайт объявлений, поезд, телефон.
import { CARS, FAULTS, BUDGET, TICKET, CURRENCY } from './data.js';
import { rng, lerp, clock, noise2 } from './util.js';
import * as R from './road.js';
const root = document.getElementById('ui'), $ = (id) => document.getElementById(id);
export const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return document.importNode(t.content.firstChild, true); }; // importNode: иначе на canvas не работают шрифты
export const money = (n) => `${Math.round(n).toLocaleString('ru-RU')} ${CURRENCY}`;
let subT;
export function say(text, who, sec) { const s = $('sub'); s.replaceChildren(); if (who) { const i = document.createElement('i'); i.textContent = who + ': '; s.append(i); } s.append(text); s.classList.add('on'); clearTimeout(subT); subT = setTimeout(() => s.classList.remove('on'), (sec || 3 + text.length * 0.055) * 1000); }
export function hint(key, text) { const h = $('hint'), v = text ? key + text : ''; if (h.dataset.v === v) return; h.dataset.v = v; h.replaceChildren(); if (text) { if (key) { const b = document.createElement('b'); b.textContent = key; h.append(b); } h.append(text); } $('dot').classList.toggle('on', !!text); }
export const fade = (on) => { $('fade').classList.toggle('off', !on); return new Promise((r) => setTimeout(r, on ? 950 : 100)); };
export const clear = () => root.replaceChildren();
export const isOpen = () => root.childElementCount > 0;

/** Диалог с вариантами. options: [текст, значение, подпись, disabled]. Возвращает значение. */
export function menu({ title, text, options, low, cash }) {
  return new Promise((res) => {
    const w = el(`<div class="wrap ${low ? 'low' : ''}"><div class="card" role="dialog"><h2></h2><p></p><div class="opts"></div></div></div>`);
    const h = w.querySelector('h2'); h.textContent = title; if (cash != null) { const m = document.createElement('span'); m.className = 'money'; m.textContent = money(cash); h.append(m); }
    const p = w.querySelector('p'); if (text) p.textContent = text; else p.remove();
    const done = (v) => { removeEventListener('keydown', kd, true); w.remove(); res(v); };
    const kd = (e) => { const n = /^Digit([1-9])$/.exec(e.code); if (n) { w.querySelectorAll('.opts button')[n[1] - 1]?.click(); e.stopPropagation(); } if (e.code === 'Escape') { const l = options.at(-1); if (!l[3]) { e.stopPropagation(); done(l[1]); } } };
    for (const [t, v, sub, dis] of options) { const b = el('<button></button>'); b.append(t); if (sub) { const s = document.createElement('span'); s.textContent = sub; b.append(s); } b.disabled = !!dis; b.onclick = () => done(v); w.querySelector('.opts').append(b); }
    addEventListener('keydown', kd, true); root.append(w); w.querySelector('button:not(:disabled)')?.focus();
  });
}
export const KEYS = [['W / S', 'газ / тормоз, стоя — задний ход'], ['A / D', 'руль'], ['Пробел', 'ручник (коротко — затянуть или отпустить)'], ['I', 'ключ: нажать — зажигание, держать — стартер, у заведённой — заглушить'], ['Мышь', 'смотреть, ЛКМ/ПКМ — крутить и нажимать всё в салоне'], ['L / K', 'свет / дальний'], ['V', 'дворники'], ['G / T', 'вентилятор печки / температура'], ['Q / E', 'поворотники'], ['O / P', 'магнитола / волна'], ['H', 'сигнал'], ['M', 'телефон: карта, сообщения, помощь'], ['F', 'выйти, сесть, взаимодействовать'], ['N, X / Z', 'ручная коробка, передача вверх / вниз'], ['Esc', 'пауза']];
export const help = () => new Promise((res) => { const w = el(`<div class="wrap"><div class="card"><h2>Управление</h2><div class="keys">${KEYS.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('')}</div><div class="opts"><button>Понятно</button></div></div></div>`); const b = w.querySelector('button'); const d = () => { removeEventListener('keydown', k, true); w.remove(); res(); }; const k = (e) => { if (e.code === 'Escape') { e.stopPropagation(); d(); } }; addEventListener('keydown', k, true); b.onclick = d; root.append(w); b.focus(); });

export function title({ canContinue, quality }) {
  return new Promise((res) => {
    clear(); const w = el(`<div class="title"><h1>COLD<br>START</h1><p>Тебе восемнадцать. Первая машина, минус двенадцать и триста километров до дома.</p><nav>${canContinue ? '<button data-v="continue">Продолжить дорогу</button>' : ''}<button data-v="new">Новая история</button><button data-v="help">Управление</button><button data-v="quality">Графика: ${quality === 'low' ? 'быстрая' : 'красивая'}</button></nav><small>Лучше в наушниках. Нужны клавиатура и мышь.</small></div>`);
    w.onclick = (e) => { const v = e.target.dataset?.v; if (!v) return; if (v === 'help') return help(); w.remove(); res(v); }; root.append(w);
  });
}

export function site(photos, cash) {
  return new Promise((res) => {
    clear(); let sort = 'price', cmp = false; const w = el('<div class="site"></div>'); root.append(w);
    const top = `<div class="top"><div class="in"><div class="logo">AUTO<em>BAZA</em></div><div>Объявления о продаже авто · 14 декабря 2013</div></div></div>`;
    const km = (c) => c.km.toLocaleString('ru-RU') + ' км';
    const list = () => {
      const L = [...CARS].sort((a, b) => (sort === 'year' ? b.year - a.year : a[sort] - b[sort]));
      w.innerHTML = `${top}<div class="in"><div class="cr">Главная › Легковые › Вильковск и область › до 3 000 ${CURRENCY}</div><div class="bar"><b>Найдено: ${L.length}</b><label>Сортировать: <select><option value="price">по цене</option><option value="km">по пробегу</option><option value="year">по году</option></select></label><span>В конверте: <b>${money(cash)}</b>. Оставь на бензин, это около 250 ${CURRENCY}.</span><button class="s" data-c style="width:auto;margin:0">${cmp ? 'Скрыть сравнение' : 'Сравнить все'}</button></div>
      ${cmp ? `<table><tr><th></th>${L.map((c) => `<th>${c.make} ${c.model}</th>`).join('')}</tr>${[['Год', (c) => c.year], ['Цена', (c) => money(c.price)], ['Пробег', km], ['Двигатель', (c) => c.engine], ['Мощность', (c) => c.hp + ' л.с.'], ['Масса', (c) => c.mass + ' кг'], ['Характер', (c) => c.traits]].map(([n, f]) => `<tr><th>${n}</th>${L.map((c) => `<td>${f(c)}</td>`).join('')}</tr>`).join('')}</table>` : ''}
      ${L.map((c) => `<div class="ad"><img src="${photos[c.id]}" alt="${c.make} ${c.model}, ${c.colorName}"><div><h3>${c.make} ${c.model}, ${c.year}</h3>${c.engine} · ${c.hp} л.с. · ${km(c)} · ${c.colorName}<p>${c.ad}</p></div><div><div class="pr">${money(c.price)}</div><button data-id="${c.id}">Смотреть</button></div></div>`).join('')}<div class="foot">AUTOBAZA не несёт ответственности за содержание объявлений. Осматривайте автомобиль при дневном свете.</div></div>`;
      const s = w.querySelector('select'); s.value = sort; s.onchange = () => { sort = s.value; list(); }; w.querySelector('[data-c]').onclick = () => { cmp = !cmp; list(); }; w.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => one(CARS.find((c) => c.id === b.dataset.id)))); w.scrollTop = 0;
    };
    const one = (c) => {
      w.innerHTML = `${top}<div class="in"><div class="cr">Главная › Легковые › ${c.make}</div><button class="s back">← К списку</button><div class="detail"><img src="${photos[c.id]}" alt="${c.make} ${c.model}"><div><h3>${c.make} ${c.model}</h3><div class="pr" style="text-align:left">${money(c.price)}</div><table style="margin-top:9px">${[['Год', c.year], ['Двигатель', c.engine], ['Мощность', c.hp + ' л.с.'], ['Привод', c.drive], ['Пробег', km(c)], ['Цвет', c.colorName], ['Где', 'Вильковск, 300 км от тебя'], ['Продавец', c.seller]].map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('')}</table><p>${c.ad}</p><p><i>${c.traits}</i></p><button data-go>Позвонить и ехать смотреть (билет ${TICKET} ${CURRENCY})</button></div></div></div>`;
      w.querySelector('.back').onclick = list; w.querySelector('[data-go]').onclick = () => { w.remove(); res(c); }; w.scrollTop = 0;
    };
    list();
  });
}

export function train(lines) {
  return new Promise((res) => {
    clear(); const w = el('<div class="train"><canvas></canvas><div class="txt"><div></div><button>Дальше</button></div></div>'); root.append(w);
    const c = w.querySelector('canvas'), g = c.getContext('2d'), tx = w.querySelector('.txt div'), b = w.querySelector('button'); let i = 0, raf; tx.textContent = lines[0]; b.focus();
    b.onclick = () => { if (++i < lines.length) tx.textContent = lines[i]; else { cancelAnimationFrame(raf); w.remove(); res(); } };
    const fl = Array.from({ length: 170 }, () => [Math.random(), Math.random(), Math.random()]);
    const draw = (t) => {
      raf = requestAnimationFrame(draw); const W = (c.width = c.clientWidth), H = (c.height = c.clientHeight), T = t / 1000;
      const sk = g.createLinearGradient(0, 0, 0, H * 0.7); sk.addColorStop(0, '#5c6a7c'); sk.addColorStop(1, '#b9b3b1'); g.fillStyle = sk; g.fillRect(0, 0, W, H);
      const layer = (sp, y, amp, col, sc, trees) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W + 8; x += 8) { const u = (x + T * sp) / sc; let h = noise2(u, sp) * amp; if (trees) h += Math.max(0, noise2(u * 0.35, 8) - 0.35) * amp * 2.6 * (0.7 + 0.3 * noise2(u * 9, 2)); g.lineTo(x, H * y - h); } g.lineTo(W, H); g.fill(); };
      layer(14, 0.6, 60, '#8f99a6', 260, 1); layer(45, 0.63, 45, '#65727c', 130, 1); layer(130, 0.68, 22, '#c3cad2', 300); layer(150, 0.69, 60, '#37444a', 90, 1); layer(420, 0.78, 16, '#dbe1e7', 380);
      g.fillStyle = '#20262a'; for (let k = 0; k < 4; k++) { const x = W * 1.3 - ((T * 900 + k * 620) % 2480) * (W / 1500); g.fillRect(x, H * 0.12, 9, H * 0.75); g.fillRect(x - 60, H * 0.2, 90, 5); }
      g.fillStyle = 'rgba(255,255,255,.75)'; for (const f of fl) { const x = W - ((f[0] * W + T * (500 + f[2] * 500)) % (W + 40)), y = (f[1] * H + T * 60 * (1 + f[2])) % H; g.fillRect(x, y, 9 + f[2] * 16, 1.4 + f[2]); }
      const sway = Math.sin(T * 2.1) * 2; g.save(); g.translate(0, sway); g.fillStyle = '#1b1712'; g.beginPath(); g.rect(-20, -20, W + 40, H + 40); g.roundRect(W * 0.12, H * 0.08, W * 0.76, H * 0.6, 34); g.fill('evenodd'); g.strokeStyle = '#4a4236'; g.lineWidth = 10; g.beginPath(); g.roundRect(W * 0.12, H * 0.08, W * 0.76, H * 0.6, 34); g.stroke(); g.fillStyle = '#4a4236'; g.fillRect(W * 0.12, H * 0.24, W * 0.76, 7); g.fillStyle = '#33291e'; g.fillRect(W * 0.3, H * 0.71, W * 0.4, 16);
      g.fillStyle = 'rgba(255,190,110,.05)'; g.fillRect(0, 0, W, H); g.fillStyle = '#c9b08a'; const gx = W * 0.62, gy = H * 0.71; g.globalAlpha = 0.75; g.fillRect(gx, gy - 54, 34, 54); g.fillStyle = '#7a3b14'; g.fillRect(gx + 3, gy - 38, 28, 35); g.globalAlpha = 1; g.restore();
    }; raf = requestAnimationFrame(draw);
  });
}

export function phone(st, opts) {
  return new Promise((res) => {
    const w = el(`<div class="wrap"><div class="phone" role="dialog" aria-label="Телефон"><header><span>${clock(st.hour)}</span><span>${st.temp}°  ·  ${st.signal}</span></header><canvas width="760" height="620"></canvas><div class="msgs"></div><div class="opts"></div></div></div>`), g = w.querySelector('canvas').getContext('2d');
    const pts = []; for (let s = 0; s <= R.LENGTH; s += 100) pts.push(R.at(s)); const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), z0 = Math.min(...pts.map((p) => p.z)), z1 = Math.max(...pts.map((p) => p.z));
    // маршрут рисуем слева направо
    const m = (p) => [lerp(46, 714, (z1 - p.z) / (z1 - z0)), lerp(285, 395, (p.x - x0) / (x1 - x0))]; g.fillStyle = '#dfe3dc'; g.fillRect(0, 0, 760, 620); const r = rng(2); g.fillStyle = '#c4d3bb'; for (let i = 0; i < 26; i++) { g.beginPath(); g.ellipse(r() * 760, r() * 620, 30 + r() * 80, 20 + r() * 45, r(), 0, 7); g.fill(); } g.fillStyle = '#a9c8de'; const lk = m(R.at(7800, 150)); g.beginPath(); g.ellipse(lk[0], lk[1] + 34, 32, 20, 0, 0, 7); g.fill();
    const line = (a, b, c, wd) => { g.strokeStyle = c; g.lineWidth = wd; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let s = a; s <= b; s += 100) g.lineTo(...m(R.at(s))); g.stroke(); }; line(0, R.LENGTH, '#fff', 15); line(0, R.LENGTH, '#d9983b', 9); line(Math.max(0, st.s), R.LENGTH, '#2f74d0', 9);
    g.textAlign = 'center'; R.POIS.forEach((p, i) => { const [x, y] = m(R.at(p.s)); g.fillStyle = '#263238'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.font = '600 21px Arial'; const t = { start: 'Вильковск', home: 'Дом', nafta1: 'НАФТА', nafta2: 'НАФТА', lake: 'Озеро', cafe: 'У Марты' }[p.id]; g.fillText(t, Math.min(700, Math.max(60, x)), y + (i % 2 ? -26 : 40)); }); const [cx, cy] = m(R.at(st.s)); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 15, 0, 7); g.fill(); g.fillStyle = '#1f6fe0'; g.beginPath(); g.arc(cx, cy, 10, 0, 7); g.fill(); g.fillStyle = '#263238'; g.textAlign = 'left'; g.font = '700 34px Arial'; g.fillText(`До дома ${R.kmLeft(st.s)} км`, 26, 52); g.font = '24px Arial'; g.fillText(st.goal || '', 26, 88, 710);
    const ms = w.querySelector('.msgs'); for (const [who, t] of st.msgs) { const d = el('<div class="m"><b></b></div>'); d.firstChild.textContent = who; d.append(t); ms.append(d); }
    const done = (v) => { removeEventListener('keydown', kd, true); w.remove(); res(v); }; const kd = (e) => { if (['Escape', 'KeyM'].includes(e.code)) { e.stopPropagation(); done(null); } }; addEventListener('keydown', kd, true);
    for (const [t, v, sub] of [...opts, ['Убрать телефон', null, 'M']]) { const b = el('<button></button>'); b.append(t); if (sub) { const s = document.createElement('span'); s.textContent = sub; b.append(s); } b.onclick = () => done(v); w.querySelector('.opts').append(b); } root.append(w); ms.scrollTop = 1e5;
  });
}

/** Торг. found — найденные неисправности. Возвращает цену или null. */
export async function haggle(spec, st, found, cash) {
  // состояние торга живёт между разговорами, терпение не восстанавливается
  let { price = spec.price, floor = spec.price * spec.floor, pat = 3 } = st, line = st.price ? `Ну? ${money(price)}, как говорили.` : `Ну что, как тебе? Прошу ${money(price)}. Машина хорошая.`;
  st.used ||= []; const args = found.filter((f) => !st.used.includes(f));
  for (;;) {
    const step = Math.round((price * 0.06) / 10) * 10;
    const o = [...args.map((f) => [`«${FAULTS[f].name}. Это надо учитывать»`, f, 'аргумент']), ...(pat > 0 ? [[`Предложить ${money(price - step)}`, 'a', `−${step}`], [`Предложить ${money(price - step * 2)}`, 'b', `−${step * 2}`]] : []), [`По рукам, ${money(price)}`, 'buy', cash < price ? 'не хватает денег' : `останется ${money(cash - price)}`, cash < price], ['Подумать и осмотреть ещё', 'back']];
    const v = await menu({ title: spec.seller, text: line, options: o, low: true, cash });
    Object.assign(st, { price, floor, pat }); if (v === 'buy') return price; if (v === 'back') return null;
    if (FAULTS[v]) { const cut = Math.round(Math.min(FAULTS[v].price * 0.65, price * 0.11) / 10) * 10; args.splice(args.indexOf(v), 1); st.used.push(v); price -= cut; floor -= cut * 0.9; line = `${['Глазастый. Ладно', 'Ну да, есть такое. Хорошо', 'Я думал, не заметишь. Скину', 'Зимой у всех так. Но ладно'][args.length % 4]}, ${money(price)}.`; continue; }
    const offer = price - step * (v === 'b' ? 2 : 1);
    if (offer >= floor) { price = offer; pat -= 0.5; line = `Эх… ${money(price)}, и только потому, что вижу: в хорошие руки.`; } else { pat -= v === 'b' ? 1.5 : 1; line = pat > 0 ? `Не-не, за ${money(offer)} я сам на ней ездить буду. ${money(price)}.` : `Всё, парад закончен. ${money(price)} или я пошёл греться.`; }
  }
}
export { BUDGET };
