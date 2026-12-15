/* مسیر — personal coaching app. Data lives on this device and syncs to a private GitHub repo the owner controls. */
(() => {
'use strict';
const VER = 1;
const LS = 'masir.v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fa = n => Number(n).toLocaleString('fa-IR');
const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };
const fmt = (d, o) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', o).format(d);
const wk = d => add(d, -((d.getDay() - 4 + 7) % 7));           // coaching week: Thursday → Wednesday
const now = () => Date.now();
const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 7);
const hm = m => { m = Math.round(m); if (m < 60) return fa(m) + ' دقیقه'; const h = Math.floor(m / 60), r = m % 60; return fa(h) + ' ساعت' + (r ? ' و ' + fa(r) + ' دقیقه' : ''); };
const hr = m => fa(Math.round(m / 6) / 10);

/* ---------- axes: keys and colours are fixed; all words come from config.json in the private repo ---------- */
const KEYS = ['sp', 'ai', 'so', 'jb'];
const BASE = {
  sp: { name: 'معنویت و خودشناسی', budget: 180, habits: [], lists: [] },
  ai: { name: 'کسب‌وکار هوش مصنوعی', budget: 540, habits: [], lists: [] },
  so: { name: 'جامعه‌شناسی', budget: 120, habits: [], lists: [] },
  jb: { name: 'کوچینگ تحصیلی', budget: 30, habits: [], lists: [] },
};

/* ---------- state ---------- */
let S = load();
function load() {
  try { const s = JSON.parse(localStorage.getItem(LS)); if (s && s.v === VER) return s; } catch (e) {}
  return { v: VER, recs: {}, dirty: {}, remote: { config: null, plan: null }, gh: { owner: '', repo: '', token: '' }, lastSync: 0 };
}
function persist() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { toast('حافظه گوشی پر است'); } }
const cfg = () => S.remote.config || {};
const AX = k => ({ ...BASE[k], ...((cfg().axes || {})[k] || {}) });
const plan = () => S.remote.plan || {};
function put(k, rec) { S.recs[k] = { ...rec, u: now() }; S.dirty[k] = 1; persist(); scheduleSync(); }
const rec = k => S.recs[k] && !S.recs[k].del ? S.recs[k] : null;
const recsWith = p => Object.keys(S.recs).filter(k => k.startsWith(p) && !S.recs[k].del).map(k => [k, S.recs[k]]);

/* day records */
const dayKey = d => 'day:' + key(d);
const emptyDay = () => ({ h: {}, energy: 0, mood: 0, min: {}, sentence: '', note: '', top: ['', '', ''], topDone: [false, false, false] });
const getDay = d => ({ ...emptyDay(), ...(rec(dayKey(d)) || {}) });
function setDay(d, fn) { const x = structuredClone(getDay(d)); delete x.u; fn(x); put(dayKey(d), x); }
function axMin(day, k) {
  let m = (day.min || {})[k] || 0;
  for (const h of AX(k).habits || []) if (day.h && day.h[h.id]) m += h.min || 0;
  return m;
}
function weekStats(ws) {
  const m = {}, hab = {}; KEYS.forEach(k => m[k] = 0); let en = [], md = [], logged = 0;
  for (let i = 0; i < 7; i++) {
    const d = add(ws, i); if (d > today()) break; const r = rec(dayKey(d)); if (!r) continue; const day = getDay(d); logged++;
    KEYS.forEach(k => m[k] += axMin(day, k));
    Object.entries(day.h || {}).forEach(([id, v]) => { if (v) hab[id] = (hab[id] || 0) + 1; });
    if (day.energy) en.push(day.energy); if (day.mood) md.push(day.mood);
  }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  return { m, hab, en: avg(en), md: avg(md), logged, total: KEYS.reduce((a, k) => a + m[k], 0) };
}
function streak(id) { let n = 0, d = today(); if (!getDay(d).h[id]) d = add(d, -1); while (getDay(d).h[id]) { n++; d = add(d, -1); } return n; }
function budgetOf(k) { const b = (plan().week === key(wk(today())) && plan().budget) || {}; return b[k] ?? AX(k).budget ?? 0; }

/* week tasks: coach's plan + own */
function weekTasks(ws, k) {
  const wkId = key(ws), out = [];
  if (plan().week === wkId) (plan().tasks || []).forEach(t => { if (!k || t.ax === k) out.push({ id: t.id, ax: t.ax, t: t.t, coach: true, done: !!(rec('done:' + wkId + ':' + t.id) || {}).v }); });
  recsWith('my:' + wkId + ':').forEach(([kk, r]) => { if (!k || r.ax === k) out.push({ id: kk.split(':')[2], ax: r.ax, t: r.t, coach: false, done: !!r.done }); });
  return out;
}
function toggleTask(ws, t, v) {
  const wkId = key(ws);
  if (t.coach) put('done:' + wkId + ':' + t.id, { v });
  else { const k = 'my:' + wkId + ':' + t.id; put(k, { ...rec(k), done: v }); }
}

/* ---------- UI helpers ---------- */
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2300); }
const ICON = {
  gear: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
};
function syncBadge() {
  if (!S.gh.token) return '<span class="sync off"><i></i>همگام‌سازی هنوز وصل نشده</span>';
  if (syncErr) return '<span class="sync err"><i></i>' + esc(syncErr) + '</span>';
  const pend = Object.keys(S.dirty).length;
  if (syncing) return '<span class="sync"><i></i>در حال همگام‌سازی…</span>';
  if (pend) return '<span class="sync off"><i></i>' + fa(pend) + ' تغییر در انتظار همگام‌سازی</span>';
  return '<span class="sync"><i></i>همگام · ' + (S.lastSync ? esc(fmt(new Date(S.lastSync), { hour: '2-digit', minute: '2-digit' })) : '') + '</span>';
}
function ring(p, c, size = 58) {
  const r = 24, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p));
  return `<svg class="ring" viewBox="0 0 58 58" width="${size}" height="${size}" aria-hidden="true"><circle cx="29" cy="29" r="${r}" fill="none" stroke="var(--soft)" stroke-width="7"/><circle cx="29" cy="29" r="${r}" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C * v} ${C}" transform="rotate(-90 29 29)"/><text x="29" y="33.5" text-anchor="middle" font-size="13" font-weight="800" fill="var(--ink)" font-family="V">${fa(Math.round(v * 100))}٪</text></svg>`;
}
const PETAL = 'M0,-14 C 24,-34 30,-64 0,-96 C -30,-64 -24,-34 0,-14Z';
const SMALL = 'M0,-30 C 12,-42 14,-56 0,-70 C -14,-56 -12,-42 0,-30Z';
function rosette(stats) {
  let g = '';
  [45, 135, 225, 315].forEach(a => g += `<path d="${SMALL}" transform="rotate(${a})" fill="rgba(255,255,255,.16)"/>`);
  KEYS.forEach((k, i) => {
    const p = Math.min(1, budgetOf(k) ? stats.m[k] / budgetOf(k) : 0), rr = 14 + p * 84;
    g += `<clipPath id="cp${k}"><path d="${PETAL}" transform="rotate(${i * 90})"/></clipPath>
      <path d="${PETAL}" transform="rotate(${i * 90})" fill="rgba(255,255,255,.13)" stroke="rgba(255,255,255,.35)" stroke-width="1"/>
      <circle class="petal-fill" cx="0" cy="0" r="${rr}" fill="var(--${k})" clip-path="url(#cp${k})"/>
      <path d="${PETAL}" transform="rotate(${i * 90})" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>`;
  });
  const tb = KEYS.reduce((a, k) => a + budgetOf(k), 0);
  g += `<circle r="27" fill="var(--field)" stroke="rgba(255,255,255,.5)" stroke-width="1.2"/>
    <text y="2" text-anchor="middle" font-size="19" font-weight="800" fill="#fff">${hr(stats.total)}</text>
    <text y="16" text-anchor="middle" font-size="7.5" fill="rgba(255,255,255,.8)">از ${hr(tb)} ساعت</text>`;
  return `<svg class="rosette" viewBox="-100 -100 200 200" role="img" aria-label="پیشرفت ساعت‌های این هفته در چهار محور">${g}</svg>`;
}
function hero(inner, cls = '', style = '') { return `<header class="hero ${cls}" style="${style}">${inner}</header>`; }
function topbar(title, sub, back) {
  return `<div class="top">${back ? `<a class="iconbtn" href="${back}" aria-label="بازگشت">${ICON.back}</a>` : ''}<div class="sp"><div class="hello">${sub}</div><h1>${title}</h1></div><a class="iconbtn" href="#settings" aria-label="تنظیمات">${ICON.gear}</a></div><div>${syncBadge()}</div>`;
}

/* ---------- views ---------- */
let curDay = today();
const V = {};

V.home = () => {
  const ws = wk(today()), st = weekStats(ws), c = cfg(), h = new Date().getHours();
  const greet = (h < 12 ? 'صبح بخیر' : h < 17 ? 'روز بخیر' : 'عصر بخیر') + (c.name ? ' ' + esc(c.name) : '');
  const dayN = Math.round((today() - ws) / 864e5) + 1;
  let html = hero(topbar(esc(fmt(today(), { weekday: 'long', day: 'numeric', month: 'long' })), greet) +
    `<div class="rosette-wrap">${rosette(st)}<div class="legend">${KEYS.map(k => `<span><i class="dot" style="background:var(--${k})"></i>${esc(AX(k).name)}<b class="num">${hr(st.m[k])}</b></span>`).join('')}</div></div>` +
    `<div class="coachline"><small>روز ${fa(dayN)} از ۷ · ${esc(plan().week === key(ws) && plan().title ? plan().title : 'هفته کوچینگ')}</small>${esc(plan().week === key(ws) && plan().note ? plan().note : 'برنامه این هفته بعد از اتصال به مخزن داده‌ها از طرف کوچ اینجا می‌آید.')}</div>`);

  const habits = KEYS.flatMap(k => (AX(k).habits || []).map(hb => ({ ...hb, k })));
  const d = getDay(today());
  html += `<section class="sec"><h2>امروز<a class="more" href="#today">ثبت کامل ←</a></h2>`;
  html += habits.length ? habits.map(hb => habitBtn(hb, d)).join('') : '<div class="card mut small">عادت‌ها از فایل تنظیمات کوچ خوانده می‌شوند.</div>';
  if (!d.energy) html += `<a class="card" href="#today" style="display:block;margin-top:10px;text-decoration:none;color:inherit"><b>انرژی و حال امروز را هنوز ثبت نکرده‌ای</b><div class="mut small">کمتر از ده ثانیه طول می‌کشد.</div></a>`;
  html += `</section><section class="sec"><h2>چهار محور<a class="more" href="#axes">همه ←</a></h2><div class="grid2">`;
  html += KEYS.map(k => {
    const a = AX(k), b = budgetOf(k), p = b ? st.m[k] / b : 0, open = weekTasks(ws, k).filter(t => !t.done);
    return `<a class="tile" href="#axis-${k}" style="--c:var(--${k});--t:var(--${k}-t)"><div class="name">${esc(a.name)}</div>
      <div class="row">${ring(p, `var(--${k})`)}<div class="hrs"><b class="num">${hr(st.m[k])} ساعت</b>از ${hr(b)} ساعت</div></div>
      <div class="next"><span>قدم بعدی: </span>${open.length ? esc(open[0].t) : 'کارهای این هفته تمام شده'}</div></a>`;
  }).join('') + '</div></section>';
  const all = weekTasks(ws), done = all.filter(t => t.done).length;
  if (all.length) html += `<section class="sec"><h2>برنامه این هفته<span class="more num">${fa(done)} از ${fa(all.length)}</span></h2><div class="card">${all.map(t => taskRow(t, ws)).join('')}</div></section>`;
  return html;
};

function habitBtn(hb, d) {
  const on = !!(d.h || {})[hb.id], s = (hb.target || 7) >= 3 ? streak(hb.id) : 0;
  return `<button class="habit ${on ? 'on' : ''}" data-habit="${esc(hb.id)}" aria-pressed="${on}" style="--c:var(--${hb.k})"><span class="chk">${ICON.check}</span><span><b>${esc(hb.t)}</b><small>${esc(hb.s || '')}</small></span>${s ? `<span class="streak">${fa(s)} روز پیاپی</span>` : ''}</button>`;
}
function taskRow(t, ws) {
  return `<label class="task ${t.done ? 'done' : ''}" style="--c:var(--${t.ax})"><input type="checkbox" data-task="${esc(t.id)}" data-coach="${t.coach ? 1 : 0}" data-ax="${t.ax}" data-ws="${key(ws)}" ${t.done ? 'checked' : ''}><span class="t">${esc(t.t)}</span>${t.coach ? '' : `<button class="del" data-deltask="${esc(t.id)}" data-ws="${key(ws)}" aria-label="حذف">×</button>`}</label>`;
}

V.today = () => {
  const d = getDay(curDay), t = today(), diff = Math.round((t - curDay) / 864e5), ws = wk(curDay);
  const label = diff === 0 ? 'امروز' : diff === 1 ? 'دیروز' : fa(diff) + ' روز پیش';
  let html = hero(`<div class="daynav"><button class="iconbtn" data-go="-1" aria-label="روز قبل">${ICON.prev}</button><div class="sp"><div class="hello">${label}</div><b>${esc(fmt(curDay, { weekday: 'long', day: 'numeric', month: 'long' }))}</b></div><button class="iconbtn" data-go="1" aria-label="روز بعد" ${diff <= 0 ? 'disabled style="opacity:.3"' : ''}>${ICON.next}</button></div>
    <div class="week">${Array.from({ length: 7 }, (_, i) => { const x = add(ws, i), dd = getDay(x), hs = KEYS.flatMap(k => AX(k).habits || []); return `<button data-day="${key(x)}" class="${key(x) === key(curDay) ? 'cur' : ''}" ${x > t ? 'disabled style="opacity:.35"' : ''}><span>${esc(fmt(x, { weekday: 'narrow' }))}</span><span class="pips">${hs.map(h => `<i class="${dd.h[h.id] ? 'on' : ''}"></i>`).join('') || '<i></i>'}</span></button>`; }).join('')}</div>`);
  const habits = KEYS.flatMap(k => (AX(k).habits || []).map(hb => ({ ...hb, k })));
  html += `<section class="sec"><h2>عادت‌ها</h2>${habits.map(hb => habitBtn(hb, d)).join('') || '<div class="card mut small">بعد از اتصال به مخزن داده‌ها، عادت‌ها اینجا می‌آیند.</div>'}`;
  const sh = habits.find(h => h.sentence); if (sh) html += `<div class="lbl">${esc(sh.sentenceLabel || 'جمله امشب')}<span>${esc(sh.short || '')}</span></div><input type="text" id="sentence" value="${esc(d.sentence)}" placeholder="یک جمله…">`;
  html += `</section><section class="sec"><h2>انرژی و حال</h2><div class="card">
    <div class="lbl" style="margin-top:0">انرژی<span>۱ خیلی کم · ۵ عالی</span></div><div class="scale">${[1, 2, 3, 4, 5].map(n => `<button data-scale="energy" data-n="${n}" class="${d.energy === n ? 'on' : ''}">${fa(n)}</button>`).join('')}</div>
    <div class="lbl">حال<span>۱ خیلی بد · ۵ عالی</span></div><div class="scale">${[1, 2, 3, 4, 5].map(n => `<button data-scale="mood" data-n="${n}" class="${d.mood === n ? 'on' : ''}">${fa(n)}</button>`).join('')}</div></div></section>`;
  html += `<section class="sec"><h2>زمان روی محورها</h2><div class="card">${KEYS.map(k => `<div class="axlog" style="--c:var(--${k})"><i class="dot" style="background:var(--${k})"></i><div class="n">${esc(AX(k).name)}<small class="num">${hm(axMin(d, k))}</small></div><div class="step"><button data-min="${k}" data-m="-15" aria-label="کم کردن ۱۵ دقیقه">−</button><button class="p" data-min="${k}" data-m="15"><span dir="ltr">+۱۵</span></button><button class="p" data-min="${k}" data-m="60"><span dir="ltr">+۶۰</span></button></div></div>`).join('')}</div><p class="mut small">زمان عادت‌های تیک‌خورده خودکار به محور خودش اضافه می‌شود.</p></section>`;
  html += `<section class="sec"><h2>سه کار مهم امروز</h2><div class="card">${[0, 1, 2].map(i => `<div class="task" style="--c:var(--field2)"><input type="checkbox" data-top="${i}" ${d.topDone[i] ? 'checked' : ''} aria-label="انجام شد"><input type="text" data-toptext="${i}" value="${esc(d.top[i])}" placeholder="کار ${fa(i + 1)}"></div>`).join('')}</div></section>`;
  html += `<section class="sec"><h2>یادداشت روز</h2><textarea id="dnote" placeholder="هر چیزی که می‌خواهی کوچ بداند">${esc(d.note)}</textarea></section>`;
  return html;
};

V.axes = () => {
  const ws = wk(today()), st = weekStats(ws);
  let html = hero(topbar('چهار محور', 'نقشه ده‌ساله'));
  html += `<section class="sec">${KEYS.map(k => { const a = AX(k), b = budgetOf(k); return `<a class="tile" href="#axis-${k}" style="--c:var(--${k});--t:var(--${k}-t);min-height:0;margin-bottom:12px"><div class="row" style="align-items:flex-start">${ring(b ? st.m[k] / b : 0, `var(--${k})`, 64)}<div style="flex:1"><div class="name">${esc(a.name)}</div><div class="role">${esc(a.role || '')}</div><div class="small" style="margin-top:6px">${esc(a.vision || '')}</div></div></div></a>`; }).join('')}</section>`;
  return html;
};

V.axis = k => {
  const a = AX(k), ws = wk(today()), st = weekStats(ws), b = budgetOf(k), tasks = weekTasks(ws, k);
  let html = hero(topbar(esc(a.name), esc(a.role || 'محور'), '#axes') +
    `<div class="row" style="margin-top:16px;gap:16px"><div style="background:var(--card);border-radius:50%;padding:4px">${ring(b ? st.m[k] / b : 0, `var(--${k})`, 76)}</div><div><div class="hello">این هفته</div><div style="font-size:24px;font-weight:800" class="num">${hr(st.m[k])} از ${hr(b)} ساعت</div></div></div>`,
    'axhero', `--c:var(--${k})`);
  html += `<div style="--c:var(--${k});--t:var(--${k}-t)">`;
  html += `<section class="sec"><h2>از چشم‌انداز تا این هفته</h2><div class="card chain">
    ${[['چشم‌انداز ده‌ساله', a.vision], ['هدف یک‌ساله', a.year], ['هدف این فصل', a.quarter]].map(([l, v]) => `<div class="lv ${v ? '' : 'empty'}"><small>${l}</small><p>${v ? esc(v) : 'در جلسه این محور با کوچ تعیین می‌شود.'}</p></div>`).join('')}
    <div class="lv"><small>این هفته</small><p>${fa(tasks.filter(t => t.done).length)} از ${fa(tasks.length)} کار انجام شده</p></div></div></section>`;
  html += `<section class="sec"><h2>کارهای این هفته</h2><div class="card">${tasks.map(t => taskRow(t, ws)).join('') || '<p class="mut small" style="margin:0">کاری برای این هفته ثبت نشده.</p>'}
    <form class="addrow" data-addtask="${k}"><input type="text" name="t" placeholder="کار تازه برای این محور" aria-label="کار تازه"><button>افزودن</button></form></div></section>`;
  for (const hb of a.habits || []) {
    let n = 0; for (let i = 0; i < 7; i++) { const x = add(ws, i); if (x <= today() && getDay(x).h[hb.id]) n++; }
    html += `<section class="sec"><h2>${esc(hb.t)}</h2><div class="card"><div class="metric"><b class="num">${fa(n)}</b><span class="mut">از ${fa(hb.target || 7)} بار این هفته${(hb.target || 7) >= 3 ? ' · ' + fa(streak(hb.id)) + ' روز پیاپی' : ''}</span></div><div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, n / (hb.target || 7) * 100)}%"></i></div>
      <div style="display:grid;grid-template-columns:repeat(28,1fr);gap:3px;margin-top:14px" aria-label="۲۸ روز اخیر">${Array.from({ length: 28 }, (_, i) => { const x = add(today(), i - 27); return `<i style="aspect-ratio:1;border-radius:3px;background:${getDay(x).h[hb.id] ? `var(--${k})` : 'var(--soft)'}"></i>`; }).join('')}</div><div class="mut small" style="margin-top:6px">۲۸ روز اخیر</div></div></section>`;
  }
  if ((a.habits || []).some(h => h.sentence)) {
    const sents = recsWith('day:').filter(([, r]) => r.sentence).sort((x, y) => y[0].localeCompare(x[0])).slice(0, 7);
    html += `<section class="sec"><h2>دفترچه جمله‌ها</h2><div class="card">${sents.map(([kk, r]) => `<div class="decision" style="display:block"><small class="mut">${esc(fmt(parse(kk.slice(4)), { weekday: 'long', day: 'numeric', month: 'long' }))}</small><div>${esc(r.sentence)}</div></div>`).join('') || '<p class="mut small" style="margin:0">جمله‌های شبانه اینجا جمع می‌شوند.</p>'}</div></section>`;
  }
  for (const L of a.lists || []) {
    const items = recsWith('item:' + k + ':' + L.id + ':').sort((x, y) => (x[1].c || 0) - (y[1].c || 0));
    const cnt = L.countDone ? items.filter(([, r]) => r.done).length : items.length;
    html += `<section class="sec"><h2>${esc(L.t)}${L.target ? `<span class="more num">${fa(cnt)} از ${fa(L.target)}</span>` : ''}</h2><div class="card">${L.hint ? `<p class="mut small" style="margin:0 0 6px">${esc(L.hint)}</p>` : ''}${L.target ? `<div class="bar" style="margin-bottom:8px"><i style="width:${Math.min(100, cnt / L.target * 100)}%"></i></div>` : ''}
      ${items.map(([kk, r]) => `<label class="task ${r.done ? 'done' : ''}"><input type="checkbox" data-item="${esc(kk)}" ${r.done ? 'checked' : ''}><span class="t">${esc(r.t)}</span><button class="del" data-delitem="${esc(kk)}" aria-label="حذف">×</button></label>`).join('')}
      <form class="addrow" data-additem="${k}:${esc(L.id)}"><input type="text" name="t" placeholder="${esc(L.ph || 'مورد تازه')}" aria-label="${esc(L.t)}"><button>افزودن</button></form></div></section>`;
  }
  if ((a.decisions || []).length) html += `<section class="sec"><h2>تصمیم‌های باز</h2><div class="card">${a.decisions.map(x => `<div class="decision">${esc(x)}</div>`).join('')}</div></section>`;
  return html + '</div>';
};

V.review = () => {
  const ws = wk(today()), wid = key(ws), st = weekStats(ws), r = rec('rev:' + wid) || {};
  const Q = [['wins', 'این هفته چه چیزی خوب پیش رفت؟'], ['obst', 'چه چیزی مانع شد یا عقب ماند؟'], ['energy', 'حال و انرژی‌ات این هفته چطور بود و چرا؟'], ['lesson', 'چه درسی گرفتی؟'], ['next', 'مهم‌ترین تمرکز هفته بعد چیست؟']];
  let html = hero(topbar('بازبینی چهارشنبه', esc(fmt(ws, { day: 'numeric', month: 'long' }) + ' تا ' + fmt(add(ws, 6), { day: 'numeric', month: 'long' }))));
  const habits = KEYS.flatMap(k => AX(k).habits || []);
  html += `<section class="sec"><div class="kpis">
    <div class="kpi"><small>زمان روی محورها</small><b class="num">${hr(st.total)} ساعت</b></div>
    <div class="kpi"><small>روزهای ثبت‌شده</small><b class="num">${fa(st.logged)} از ۷</b></div>
    ${habits.map(h => `<div class="kpi"><small>${esc(h.short || h.t)}</small><b class="num">${fa(st.hab[h.id] || 0)} از ${fa(h.target || 7)}</b></div>`).join('')}
    <div class="kpi"><small>میانگین انرژی</small><b class="num">${st.en ? fa(Math.round(st.en * 10) / 10) : '–'}</b></div>
    <div class="kpi"><small>میانگین حال</small><b class="num">${st.md ? fa(Math.round(st.md * 10) / 10) : '–'}</b></div></div>
    <div class="card" style="margin-top:12px">${KEYS.map(k => { const b = budgetOf(k); return `<div style="margin:6px 0 12px;--c:var(--${k})"><div class="row small"><span><i class="dot" style="background:var(--${k})"></i> ${esc(AX(k).name)}</span><span class="mut num" style="margin-inline-start:auto">${hr(st.m[k])} از ${hr(b)} ساعت</span></div><div class="bar" style="margin-top:6px"><i style="width:${b ? Math.min(100, st.m[k] / b * 100) : 0}%"></i></div></div>`; }).join('')}</div></section>`;
  html += `<section class="sec"><h2>پرسش‌های بازبینی</h2><form id="revform">${Q.map(([id, q]) => `<div class="q"><label for="q-${id}">${q}</label><textarea id="q-${id}" name="${id}">${esc(r[id] || '')}</textarea></div>`).join('')}<button class="pri">${r.u ? 'به‌روزرسانی بازبینی' : 'ثبت بازبینی'}</button></form>${r.u ? `<p class="mut small">آخرین ثبت: ${esc(fmt(new Date(r.u), { weekday: 'long', hour: '2-digit', minute: '2-digit' }))}</p>` : ''}</section>`;
  const replies = plan().replies || {};
  const past = recsWith('rev:').filter(([k]) => k !== 'rev:' + wid).sort((a, b) => b[0].localeCompare(a[0]));
  if (past.length) html += `<section class="sec"><h2>بازبینی‌های قبلی</h2>${past.map(([k, v]) => `<details class="past"><summary>${esc(fmt(parse(k.slice(4)), { day: 'numeric', month: 'long' }))}</summary>${Q.map(([id, q]) => v[id] ? `<p><b>${q}</b><br>${esc(v[id])}</p>` : '').join('')}${replies[k.slice(4)] ? `<div class="note"><b>پاسخ کوچ</b>\n${esc(replies[k.slice(4)])}</div>` : ''}</details>`).join('')}</section>`;
  return html;
};

V.trends = () => {
  let html = hero(topbar('روندها', '۲۸ روز اخیر'));
  html += `<section class="sec"><h2>انرژی و حال</h2><div class="card"><div class="fig"><svg id="ch1" role="img" aria-label="نمودار انرژی و حال"></svg></div><div class="row small mut"><span><i class="dot" style="background:var(--jb)"></i> انرژی</span><span><i class="dot" style="background:var(--ai)"></i> حال</span></div></div></section>`;
  html += `<section class="sec"><h2>زمان روزانه روی محورها</h2><div class="card"><div class="fig"><svg id="ch2" role="img" aria-label="نمودار زمان روزانه"></svg></div><div class="row small mut">${KEYS.map(k => `<span><i class="dot" style="background:var(--${k})"></i> ${esc(AX(k).name)}</span>`).join('')}</div></div></section>`;
  const weeks = Array.from({ length: 6 }, (_, i) => wk(add(today(), -7 * i))).reverse();
  html += `<section class="sec"><h2>هفته به هفته (ساعت)</h2><div class="card" style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th style="text-align:start;padding:6px 4px">محور</th>${weeks.map(w => `<th class="num" style="padding:6px 4px;font-weight:500;color:var(--mut)">${esc(fmt(w, { day: 'numeric', month: 'short' }))}</th>`).join('')}</tr>${KEYS.map(k => `<tr style="border-top:1px solid var(--line)"><td style="padding:8px 4px"><i class="dot" style="background:var(--${k})"></i></td>${weeks.map(w => `<td class="num" style="text-align:center;padding:8px 4px">${hr(weekStats(w).m[k])}</td>`).join('')}</tr>`).join('')}</table></div></section>`;
  html += `<section class="sec"><h2>جهت و انرژی</h2><div class="card" id="insight"></div></section>`;
  return html;
};

V.settings = () => {
  const g = S.gh;
  let html = hero(topbar('تنظیمات', 'اتصال و داده‌ها', '#home'));
  html += `<section class="sec"><h2>اتصال به مخزن خصوصی GitHub</h2><div class="card"><p class="small mut" style="margin-top:0">داده‌ها اول روی همین گوشی ذخیره می‌شوند. با این اتصال، یک نسخه در مخزن خصوصی خودت نگه داشته می‌شود و کوچ برنامه هفته را از همان‌جا می‌فرستد.</p>
    <form id="ghform"><label class="field"><span>نام کاربری GitHub</span><input type="text" name="owner" value="${esc(g.owner)}" autocapitalize="off" autocomplete="off" dir="ltr"></label>
    <label class="field"><span>نام مخزن داده‌ها</span><input type="text" name="repo" value="${esc(g.repo || 'coaching-data')}" autocapitalize="off" autocomplete="off" dir="ltr"></label>
    <label class="field"><span>کلید دسترسی (توکن)</span><input type="text" name="token" value="" placeholder="${g.token ? 'ذخیره شده · برای تغییر، توکن تازه را وارد کن' : 'github_pat_…'}" autocapitalize="off" autocomplete="off" dir="ltr"></label>
    <button class="pri">ذخیره و همگام‌سازی</button></form></div></section>`;
  html += `<section class="sec"><h2>داده‌های تو</h2><div class="card"><div class="row"><button class="btn2" id="syncnow">همگام‌سازی الان</button><button class="btn2" id="csv">خروجی CSV</button><button class="btn2" id="json">پشتیبان کامل</button></div>
    <p class="small mut">آخرین همگام‌سازی: ${S.lastSync ? esc(fmt(new Date(S.lastSync), { weekday: 'long', hour: '2-digit', minute: '2-digit' })) : 'هنوز انجام نشده'}</p></div></section>`;
  return html;
};

/* ---------- charts ---------- */
function charts() {
  const s1 = $('#ch1'), s2 = $('#ch2'); if (!s1) return;
  const ds = Array.from({ length: 28 }, (_, i) => add(today(), i - 27));
  { const W = s1.clientWidth, H = s1.clientHeight, x = i => 10 + i * (W - 36) / 27, y = v => H - 22 - (v - 1) * (H - 40) / 4;
    let g = [1, 2, 3, 4, 5].map(v => `<line x1="0" x2="${W - 18}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${W - 4}" y="${y(v) + 4}" text-anchor="end">${fa(v)}</text>`).join('');
    for (const [f, c] of [['energy', 'var(--jb)'], ['mood', 'var(--ai)']]) {
      const pts = []; ds.forEach((d, i) => { const v = getDay(d)[f]; if (v) pts.push([x(i), y(v)]); });
      if (pts.length > 1) g += `<polyline fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" points="${pts.map(p => p.join(',')).join(' ')}"/>`;
      g += pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${c}"/>`).join('');
    }
    g += `<text x="${x(27)}" y="${H - 4}" text-anchor="end">امروز</text><text x="${x(0)}" y="${H - 4}" text-anchor="start">چهار هفته پیش</text>`; s1.innerHTML = g; }
  { const W = s2.clientWidth, H = s2.clientHeight, tot = ds.map(d => KEYS.reduce((a, k) => a + axMin(getDay(d), k), 0)), mx = Math.max(120, ...tot), bw = (W - 8) / 28;
    let g = `<line x1="0" x2="${W}" y1="${H - 22}" y2="${H - 22}" stroke="var(--line)"/>`;
    ds.forEach((d, i) => { let yy = H - 22; const dd = getDay(d); KEYS.forEach(k => { const h = axMin(dd, k) / mx * (H - 44); if (h > 0) { yy -= h; g += `<rect x="${4 + i * bw}" y="${yy}" width="${Math.max(2, bw - 3)}" height="${h}" rx="2" fill="var(--${k})"/>`; } }); });
    g += `<text x="4" y="12" text-anchor="start">بیشترین: ${esc(hm(mx))}</text><text x="${W - 2}" y="${H - 4}" text-anchor="end">امروز</text><text x="4" y="${H - 4}" text-anchor="start">چهار هفته پیش</text>`; s2.innerHTML = g; }
  const hi = [], lo = []; recsWith('day:').forEach(([k]) => { const d = getDay(parse(k.slice(4))); if (!d.energy) return; (KEYS.reduce((a, x) => a + axMin(d, x), 0) >= 60 ? hi : lo).push(d.energy); });
  const av = a => fa(Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10) / 10);
  $('#insight').innerHTML = hi.length >= 3 && lo.length >= 3
    ? `<p style="margin:0">در روزهایی که دست‌کم یک ساعت روی محورها کار کردی، میانگین انرژی‌ات <b>${av(hi)}</b> بوده و در بقیه روزها <b>${av(lo)}</b>.</p><p class="mut small" style="margin-bottom:0">این همان فرضیه خودت است: «با جهت، انرژی بالا می‌رود». با هر هفته ثبت، این مقایسه دقیق‌تر می‌شود.</p>`
    : '<p class="mut" style="margin:0">بعد از چند روز ثبت انرژی و زمان، اینجا نشان می‌دهد انرژی‌ات در روزهای پرجهت با روزهای کم‌جهت چه فرقی دارد.</p>';
}
const ro = new ResizeObserver(() => charts());

/* ---------- router ---------- */
function render() {
  const h = (location.hash || '#home').slice(1);
  let html, tab = h;
  if (h.startsWith('axis-') && KEYS.includes(h.slice(5))) { html = V.axis(h.slice(5)); tab = 'axes'; }
  else if (V[h]) html = V[h]();
  else { html = V.home(); tab = 'home'; }
  const view = $('#view'), y = render.last === h ? scrollY : 0;
  view.innerHTML = html;
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.r === tab));
  if (render.last !== h) { scrollTo(0, 0); } else scrollTo(0, y);
  render.last = h;
  ro.disconnect(); if ($('#ch1')) { ro.observe($('#ch1')); charts(); }
}
function soft() { // re-render without losing focus while typing
  const a = document.activeElement; if (a && (a.tagName === 'INPUT' && a.type === 'text' || a.tagName === 'TEXTAREA')) return; render();
}
addEventListener('hashchange', render);

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button,[data-habit]'); if (!b) return;
  const ds = b.dataset;
  if (ds.habit) { setDay(curDayFor(b), x => { x.h = { ...x.h, [ds.habit]: !x.h[ds.habit] }; }); render(); }
  else if (ds.scale) { setDay(curDay, x => { x[ds.scale] = x[ds.scale] === +ds.n ? 0 : +ds.n; }); render(); }
  else if (ds.min) { setDay(curDay, x => { x.min = { ...x.min, [ds.min]: Math.max(0, (x.min[ds.min] || 0) + +ds.m) }; }); render(); }
  else if (ds.go) { const n = add(curDay, +ds.go); if (n <= today()) { curDay = n; render(); } }
  else if (ds.day) { curDay = parse(ds.day); render(); }
  else if (ds.delitem) { e.preventDefault(); put(ds.delitem, { del: true }); render(); }
  else if (ds.deltask) { e.preventDefault(); put('my:' + ds.ws + ':' + ds.deltask, { del: true }); render(); }
  else if (b.id === 'syncnow') sync(true);
  else if (b.id === 'csv') download('masir-' + key(today()) + '.csv', csv(), 'text/csv');
  else if (b.id === 'json') download('masir-backup-' + key(today()) + '.json', JSON.stringify({ recs: S.recs, config: S.remote.config, plan: S.remote.plan }, null, 1), 'application/json');
});
function curDayFor(b) { return (location.hash || '#home').startsWith('#today') ? curDay : today(); }
document.addEventListener('change', e => {
  const t = e.target, ds = t.dataset;
  if (ds.task) { toggleTask(parse(ds.ws), { id: ds.task, coach: ds.coach === '1' }, t.checked); render(); }
  else if (ds.item) { put(ds.item, { ...rec(ds.item), done: t.checked }); render(); }
  else if (ds.top) { setDay(curDay, x => { x.topDone = [...x.topDone]; x.topDone[+ds.top] = t.checked; }); }
});
let typeT;
document.addEventListener('input', e => {
  const t = e.target, ds = t.dataset;
  const go = fn => { clearTimeout(typeT); typeT = setTimeout(fn, 500); };
  if (t.id === 'sentence') go(() => setDay(curDay, x => { x.sentence = t.value; }));
  else if (t.id === 'dnote') go(() => setDay(curDay, x => { x.note = t.value; }));
  else if (ds.toptext) go(() => setDay(curDay, x => { x.top = [...x.top]; x.top[+ds.toptext] = t.value; }));
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, ds = f.dataset;
  if (ds.addtask) { const v = f.t.value.trim(); if (!v) return; put('my:' + key(wk(today())) + ':' + uid(), { ax: ds.addtask, t: v, done: false }); render(); }
  else if (ds.additem) { const v = f.t.value.trim(); if (!v) return; const [k, l] = ds.additem.split(':'); put('item:' + k + ':' + l + ':' + uid(), { t: v, done: false, c: now() }); render(); }
  else if (f.id === 'revform') { const r = {}; new FormData(f).forEach((v, k) => r[k] = v); r.stats = weekStats(wk(today())); put('rev:' + key(wk(today())), r); toast('بازبینی ثبت شد. کوچ آن را می‌خواند.'); render(); }
  else if (f.id === 'ghform') { S.gh.owner = f.owner.value.trim(); S.gh.repo = f.repo.value.trim(); if (f.token.value.trim()) S.gh.token = f.token.value.trim(); persist(); sync(true); }
});

/* ---------- export ---------- */
function csv() {
  const hs = KEYS.flatMap(k => AX(k).habits || []);
  const rows = [['date', 'jalali', ...hs.map(h => h.id), 'energy', 'mood', ...KEYS.map(k => k + '_min'), 'sentence', 'note']];
  recsWith('day:').sort((a, b) => a[0].localeCompare(b[0])).forEach(([k]) => { const d = getDay(parse(k.slice(4))); rows.push([k.slice(4), fmt(parse(k.slice(4)), { year: 'numeric', month: '2-digit', day: '2-digit' }), ...hs.map(h => d.h[h.id] ? 1 : 0), d.energy || '', d.mood || '', ...KEYS.map(x => axMin(d, x)), d.sentence, d.note]); });
  return '﻿' + rows.map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
}
function download(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

/* ---------- GitHub sync ---------- */
let syncing = false, syncErr = '', syncT;
function scheduleSync() { clearTimeout(syncT); syncT = setTimeout(() => sync(false), 4000); }
const b64e = s => { const b = new TextEncoder().encode(s); let x = ''; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(x); };
const b64d = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
async function gh(path, opt = {}) {
  const r = await fetch(`https://api.github.com/repos/${encodeURIComponent(S.gh.owner)}/${encodeURIComponent(S.gh.repo)}/contents/${path}`, { cache: 'no-store', ...opt, headers: { Authorization: 'Bearer ' + S.gh.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.headers || {}) } });
  if (r.status === 404 && !opt.method) return null;
  if (r.status === 401 || r.status === 403) throw new Error('auth');
  if (r.status === 409 || r.status === 422) throw new Error('conflict');
  if (!r.ok) throw new Error('http');
  return r.json();
}
async function getJSON(path) { const r = await gh(path); return r ? { sha: r.sha, data: JSON.parse(b64d(r.content || '')) } : null; }
const fileOf = k => k.startsWith('day:') ? 'log/' + k.slice(4, 11) + '.json' : 'state.json';
async function syncFile(path) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const remote = await getJSON(path), rr = (remote && remote.data.recs) || {};
    for (const [k, v] of Object.entries(rr)) if (!S.recs[k] || (S.recs[k].u || 0) < (v.u || 0)) { S.recs[k] = v; delete S.dirty[k]; }
    const mine = {}; let changed = false;
    for (const [k, v] of Object.entries(S.recs)) if (fileOf(k) === path) { mine[k] = v; if (!rr[k] || (rr[k].u || 0) < (v.u || 0)) changed = true; }
    if (!changed) { Object.keys(mine).forEach(k => delete S.dirty[k]); return; }
    const sent = Object.keys(mine).filter(k => S.dirty[k]);
    try {
      await gh(path, { method: 'PUT', body: JSON.stringify({ message: 'app: update ' + path, content: b64e(JSON.stringify({ v: 1, recs: mine }, null, 1)), ...(remote ? { sha: remote.sha } : {}) }) });
      sent.forEach(k => { if ((S.recs[k].u || 0) <= (mine[k].u || 0)) delete S.dirty[k]; }); return;
    } catch (e) { if (e.message !== 'conflict' || attempt) throw e; }
  }
}
async function sync(manual) {
  if (!S.gh.token || !S.gh.owner || !S.gh.repo) { if (manual) toast('اول اطلاعات اتصال را در تنظیمات وارد کن'); return; }
  if (syncing) return; if (!navigator.onLine) { syncErr = 'بدون اینترنت · بعداً همگام می‌شود'; soft(); return; }
  syncing = true; syncErr = ''; soft();
  try {
    const [c, p] = await Promise.all([getJSON('config.json'), getJSON('plan.json')]);
    if (c) S.remote.config = c.data; if (p) S.remote.plan = p.data;
    const files = new Set(['state.json', fileOf(dayKey(today())), fileOf(dayKey(add(today(), -31)))]);
    Object.keys(S.dirty).forEach(k => files.add(fileOf(k)));
    for (const f of files) await syncFile(f);
    S.lastSync = now(); persist(); if (manual) toast('همگام شد');
  } catch (e) {
    syncErr = e.message === 'auth' ? 'توکن یا نام مخزن درست نیست' : 'همگام‌سازی نشد · دوباره تلاش می‌شود';
    if (manual) toast(syncErr); setTimeout(() => sync(false), 60000);
  }
  syncing = false; persist(); soft();
}
addEventListener('online', () => sync(false));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (key(today()) !== render.day) { curDay = today(); render.day = key(today()); render(); } sync(false); } });

/* ---------- start ---------- */
render.day = key(today());
render();
sync(false);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.__masir = { S, persist, render };
})();
