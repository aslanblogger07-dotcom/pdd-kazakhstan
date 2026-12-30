const calm = matchMedia('(prefers-reduced-motion: reduce)'), $ = s => document.querySelector(s), N = 40, PASS = 32, LIMIT = 40 * 60e3, DAY = 864e5, STEPS = [1, 3, 7, 14, 30], KEY = 'pddrk1';
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e ? e[k] = v : e.setAttribute(k, v); e.append(...kids.filter(k => k != null)); return e; };
const plural = (n, a, b, c) => n + '\u00a0' + (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 11 || n % 100 > 14) ? b : c);
const vopr = n => plural(n, 'вопрос', 'вопроса', 'вопросов');
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// сохранение
const blank = () => ({ lang: 'ru', box: {}, wrong: {}, tickets: {}, exams: [], ses: null });
let st = blank();
try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };

let meta, bank = {}, all = [], byId = new Map(), scenes = null, clips = new Map(), stage = null, flat = false, view = 'home', shown = false;
const get = async u => { const r = await fetch(u); if (!r.ok) throw Error(u + ' ' + r.status); return r.json(); };

const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shuffle = (a, r = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const groups = () => { const g = {}; for (const q of all) (g[q.t] ||= []).push(q.id); return g; };
// темы равномерно распределены по всей последовательности, поэтому билеты похожи по составу и не меняются
let line = [];
const makeLine = () => { const r = seeded(2027); line = Object.values(groups()).flatMap(ids => shuffle(ids, r).map((id, k) => [(k + r()) / ids.length, id])).sort((a, b) => a[0] - b[0]).map(x => x[1]); };
const ticket = n => line.slice(n * N, n * N + N);
// обучение начинается с первого непройденного билета, а когда пройдены все, с самого слабого
const nextTicket = () => { const d = st.tickets[st.lang] || {}, a = Array.from({ length: Math.ceil(line.length / N) }, (_, n) => [d[n] ? d[n][0] / ticket(n).length : -1, n]); return a.reduce((m, x) => x[0] < m[0] ? x : m)[1]; };
const examIds = () => {
  const g = Object.values(groups()).map(ids => ({ ids: shuffle(ids), w: Math.sqrt(ids.length) })), sum = g.reduce((a, x) => a + x.w, 0);
  g.forEach(x => { x.e = x.w / sum * N; x.n = Math.floor(x.e); }); let left = N - g.reduce((a, x) => a + x.n, 0);
  for (const x of [...g].sort((a, b) => (b.e - b.n) - (a.e - a.n))) if (left-- > 0) x.n++;
  return shuffle(g.flatMap(x => x.ids.slice(0, x.n)));
};
const setLang = async l => { bank[l] ||= await get(`data/${l}.json`); st.lang = l; all = bank[l]; byId = new Map(all.map(q => [q.id, q])); makeLine(); };
const topic = t => st.lang === 'kk' ? meta.topicsKk[t] : meta.topics[t];
const due = () => all.filter(q => st.box[q.id] && st.box[q.id][1] <= Date.now()).map(q => q.id);
const wrongs = () => all.filter(q => st.wrong[q.id]).map(q => q.id);

// главная
const show = (id, on) => { $(id).hidden = !on; };
const bar = v => { $('#bar').style.transform = `scaleX(${v})`; };
function home() {
  view = 'home'; document.body.classList.remove('quiz'); show('#home', 1); show('#quiz', 0); scrollTo(0, 0);
  for (const id of ['#exit', '#pos', '#timer', '#end', '#bar']) show(id, 0); show('#lang', 1); $('#name').textContent = 'ПДД Казахстан';
  for (const b of document.querySelectorAll('.cta button')) b.disabled = false;
  $('#load').textContent = ''; show('#rest', 1);
  document.querySelector(`[name=lang][value=${st.lang}]`).checked = true;
  const tn = Math.ceil(line.length / N); $('#count').textContent = `${vopr(all.length)}, ${plural(tn, 'билет', 'билета', 'билетов')}. Без ограничения времени.`;
  const d = due().length, known = all.filter(q => (st.box[q.id]?.[0] || 0) > 0).length;
  $('#m-cards').textContent = d ? `Сегодня пора повторить: ${d}.` : known ? `Выучено ${known} из ${all.length}.` : 'Карточки, которые возвращаются, пока вы не запомните.';
  const w = wrongs().length; $('#n-wrong').textContent = w; $('#wrong').disabled = !w; $('#m-wrong').textContent = w ? 'Верный ответ убирает вопрос из списка.' : 'Здесь соберутся вопросы, на которые вы ответили неверно.';
  const done = st.tickets[st.lang] || {};
  $('#tickets').replaceChildren(...Array.from({ length: tn }, (_, n) => {
    const r = done[n], size = ticket(n).length, ok = r && r[0] >= size * .8;
    return el('button', { className: 'tk' + (r ? ok ? ' ok' : ' bad' : ''), ariaLabel: `Билет ${n + 1}, ${r ? `верно ${r[0]} из ${size}` : vopr(size)}`, onclick: () => start('ticket', ticket(n), 'Билет ' + (n + 1), n) }, el('b', { textContent: n + 1 }), el('small', { textContent: r ? `${r[0]} из ${size}` : vopr(size) }));
  }));
  const g = groups();
  $('#topics').replaceChildren(...Object.keys(meta.topics).filter(t => g[t]).map(t => el('button', { className: 'tp', onclick: () => start('topic', shuffle(g[t]).slice(0, N), topic(t), t) }, el('span', { textContent: topic(t), lang: st.lang }), el('span', { textContent: g[t].length }))));
  show('#s-exams', st.exams.length);
  $('#exams').replaceChildren(...st.exams.slice(-8).reverse().map(e => el('div', { className: 'ex' }, el('span', { textContent: new Date(e.d).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) }), el('span', { textContent: `${e.ok} из ${N}` }), el('b', { className: e.ok >= PASS ? 'y' : 'n', textContent: e.ok >= PASS ? 'Сдан' : 'Не сдан' }))));
  $('.deck em').style.cssText = sprite('2.1'); stage?.hero($('#car')).catch(() => document.body.classList.add('nogl'));
}
const sprite = c => { const i = meta.signs.indexOf(c); return `background-size:${meta.cols * 100}% ${meta.rows * 100}%;background-position:${i % meta.cols / (meta.cols - 1) * 100}% ${Math.floor(i / meta.cols) / (meta.rows - 1) * 100}%`; };

// прохождение
function start(kind, ids, title, ref) {
  st.ses = { kind, title, ref, lang: st.lang, ids, i: 0, ans: ids.map(() => null), ord: ids.map(id => { const q = byId.get(id), o = q.o.map((_, k) => k); return q.f ? o : shuffle(o); }), t0: Date.now(), end: kind === 'exam' ? Date.now() + LIMIT : 0, done: 0 };
  save(); open();
}
function startCards() {
  const d = due(), fresh = line.filter(id => !st.box[id]);
  let ids = [...shuffle(d), ...fresh].slice(0, N);
  if (!ids.length) ids = [...line].sort((a, b) => st.box[a][1] - st.box[b][1]).slice(0, N);
  st.ses = { kind: 'cards', title: 'Заучивание', lang: st.lang, ids, total: ids.length, i: 0, miss: 0, done: 0 }; save(); open();
}
const S = () => st.ses, good = (s, k) => s.ans[k] === byId.get(s.ids[k]).c;
const status = (s, k) => s.ans[k] == null ? s.done ? 'bad' : 'none' : s.kind === 'exam' && !s.done ? 'done' : good(s, k) ? 'ok' : 'bad';

function open() {
  const s = S(), cards = s.kind === 'cards'; view = 'quiz'; document.body.classList.add('quiz'); show('#home', 0); show('#quiz', 1); stage?.stop();
  $('#name').textContent = s.title; show('#lang', 0); show('#exit', 1); show('#pos', 1); show('#bar', 1); show('#timer', s.kind === 'exam' && !s.done); show('#end', !cards && !s.done);
  $('#quiz').classList.toggle('solo', cards);
  $('#grid').replaceChildren(...(cards ? [] : s.ids.map((_, k) => el('button', { textContent: k + 1, onclick: () => { s.i = k; s.view = 1; save(); draw(); } }))));
  scrollTo(0, 0); tick(); draw();
}
const words = () => ({ you: st.lang === 'kk' ? 'Сіз' : 'Вы' });
// показываем ролик, если он есть; исходная схема всегда доступна кнопкой
function schemeImg(id, cls) {
  const im = el('img', { alt: 'Схема к вопросу', className: cls });
  scenes.then(m => { const v = m.get(id); if (!v) return im.remove(); const b = /viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/.exec(v.svg); if (b && cls) { const k = Math.max(1, Math.min(2, 560 / b[1])); im.width = b[1] * k; im.height = b[2] * k; } im.src = v.url ||= URL.createObjectURL(new Blob([v.svg], { type: 'image/svg+xml' })); }).catch(() => { im.alt = 'Схема не загрузилась. Обновите страницу.'; });
  return im;
}
function media(q) {
  const out = [];
  const one = q.g?.length === 1 && meta.signs.includes(q.g[0]) && stage && !q.s;
  if (q.g && !one) { const w = el('div', { className: 'sgs' }); for (const c of q.g) { if (!meta.signs.includes(c)) continue; const d = el('div', { className: 'sg', role: 'img' }); d.setAttribute('aria-label', 'Дорожный знак ' + c); d.style.cssText = sprite(c); w.append(d); } out.push(w); }
  const flatSign = () => { const d = el('div', { className: 'plate' }, el('div', { className: 'sg' })); d.firstChild.style.cssText = sprite(q.g[0]); return d; };
  for (const id of one ? [0] : q.s || []) {
    const c = one ? { id: q.g[0], sign: 1, road: { type: 'straight', rural: /^(1\.|5\.[1-4]$)/.test(q.g[0]) || /мекеннен тыс|вне населённ/i.test(q.q), arms: { N: {}, S: {} } }, signs: [{ arm: 'S', dist: 0, code: q.g[0] }] } : q.s.length > 1 && q.s.every(x => clips.get(x)?.v) ? { ...clips.get(id), v: q.s.map((x, i) => ({ ...clips.get(x).v[0], n: String(i + 1) })) } : clips.get(id); if (!c || !stage) { out.push(schemeImg(id, 'pic')); continue; }
    const box = el('div', { className: 'media' }), sw = el('button', {}), re = el('button', { textContent: 'Повторить' }), ctl = el('div', { className: 'ctl' }, re, sw);
    const set = () => { box.querySelector('img, .plate')?.remove(); sw.textContent = flat ? 'Ролик' : one ? 'Знак' : 'Схема'; re.hidden = flat; if (flat) { stage.stop(); box.prepend(one ? flatSign() : schemeImg(id, '')); } else stage.clip(box, c, words()).catch(e => { console.warn(e); ctl.remove(); box.replaceWith(one ? flatSign() : schemeImg(id, 'pic')); }); };
    sw.onclick = () => { flat = !flat; set(); }; re.onclick = () => stage.replay(); box.start = set; out.push(box, ctl); break;
  }
  return out;
}
const run = () => { const b = $('.media'); if (b?.start) { const f = b.start; b.start = null; f(); } else if (!b) stage?.stop(); };
const why = (q, ok) => el('div', { className: 'why', role: 'status' }, el('b', { className: ok ? 'y' : 'n', textContent: ok ? 'Верно' : 'Неверно' }), el('p', { textContent: q.e, lang: st.lang }), q.r ? el('small', { textContent: 'Правила: ' + q.r }) : null);
const btn = (t, c, f) => el('button', { className: 'pill ' + c, textContent: t, onclick: f });

function draw() {
  const s = S(); if (!s) return home();
  if (s.kind === 'cards') return card();
  if (s.done && !s.view) return result();
  const q = byId.get(s.ids[s.i]), a = s.ans[s.i], exam = s.kind === 'exam', lock = s.done || (!exam && a != null), body = $('#body'), key = s.t0 + ':' + s.i;
  show('#side', 1); show('#end', !s.done);
  const opts = s.ord[s.i].map((k, n) => {
    const b = el('button', { className: 'op' + (lock ? k === q.c ? ' ok' : k === a ? ' bad' : '' : ''), disabled: !!lock, onclick: () => answer(k) }, el('i', { textContent: lock && k === q.c ? '✓' : lock && k === a ? '×' : '' }), el('span', { textContent: `${n + 1}. ${q.o[k]}` }));
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === a); return b;
  });
  const box = el('div', { className: 'opts', role: 'radiogroup', lang: st.lang, ariaLabel: 'Варианты ответа' }, ...opts), tail = el('div', { id: 'tail' }, box, lock ? why(q, a === q.c) : null);
  // ответ не перезапускает ролик: меняется только нижняя часть карточки
  if (body.dataset.key === key && $('#tail')) $('#tail').replaceWith(tail);
  else { body.dataset.key = key; body.replaceChildren(el('article', { className: 'sheet' }, el('div', { className: 'num', textContent: 'Вопрос ' + (s.i + 1) }), el('h1', { className: 'q', tabIndex: -1, textContent: q.q, lang: st.lang }), ...media(q), tail)); run(); scrollTo(0, 0); $('.q').focus({ preventScroll: true }); }
  marks(); const last = s.i === s.ids.length - 1, left = s.ans.some(x => x == null), acts = [];
  if (s.done) acts.push(btn('К результату', 'gray', () => { s.view = 0; body.dataset.key = ''; draw(); }));
  else if (s.i) acts.push(btn('Назад', 'gray', () => step(-1)));
  if (!last) acts.push(btn('Дальше', lock || a != null ? '' : 'gray', () => step(1)));
  else if (!s.done) acts.push(btn('Завершить', left ? 'gray' : 'green', ask));
  $('#acts').replaceChildren(...acts);
}
function marks() {
  const s = S(), n = s.ids.length, got = s.ans.filter(a => a != null).length; $('#pos').textContent = `${s.i + 1} / ${n}`; bar(got / n);
  [...$('#grid').children].forEach((b, k) => { const v = status(s, k); b.className = v; b.ariaLabel = `Вопрос ${k + 1}` + ({ done: ', ответ дан', ok: ', верно', bad: s.ans[k] == null ? ', без ответа' : ', неверно' }[v] || ''); k === s.i && !(s.done && !s.view) ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); });
}
function step(d) { const s = S(), n = s.i + d; if (n < 0 || n >= s.ids.length) return; s.i = n; save(); draw(); }
function note(id, ok) { if (ok) delete st.wrong[id]; else st.wrong[id] = 1; }
function answer(k) {
  const s = S(), i = s.i; if (s.done || (s.kind !== 'exam' && s.ans[i] != null)) return;
  s.ans[i] = k; if (s.kind !== 'exam') note(s.ids[i], good(s, i));
  save(); const idx = [...document.querySelectorAll('.op')].indexOf(document.activeElement); draw();
  if (s.kind === 'exam') document.querySelectorAll('.op')[idx]?.focus({ preventScroll: true });
  else { $('#acts .pill:last-child')?.focus({ preventScroll: true }); $('.why')?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); }
}
function dialog(h, p, no, yes, f, red) { $('#dlg-h').textContent = h; $('#dlg-p').textContent = p; $('#dlg-no').textContent = no; $('#dlg-yes').textContent = yes; $('#dlg-yes').className = 'pill' + (red ? ' red' : ''); $('#dlg-yes').onclick = () => { $('#dlg').close(); f(); }; $('#dlg').showModal(); }
function ask() { const left = S().ans.filter(x => x == null).length; left ? dialog('Завершить сейчас?', `Без ответа осталось: ${vopr(left)}. Они засчитаются как ошибки.`, 'Вернуться', 'Завершить', finish) : finish(); }
function finish() {
  const s = S(); if (!s || s.done) return; if ($('#dlg').open) $('#dlg').close();
  s.done = Math.min(Date.now(), s.end || Infinity); const ok = s.ids.filter((_, k) => good(s, k)).length;
  if (s.kind === 'exam') { s.ids.forEach((id, k) => note(id, good(s, k))); st.exams.push({ d: s.done, ok, lang: s.lang }); st.exams = st.exams.slice(-50); }
  if (s.kind === 'ticket') (st.tickets[s.lang] ||= {})[s.ref] = [ok];
  s.view = 0; save(); $('#body').dataset.key = ''; draw();
}
function result() {
  const s = S(), n = s.ids.length, bad = s.ids.map((_, k) => k).filter(k => !good(s, k)), ok = n - bad.length, exam = s.kind === 'exam', pass = ok >= PASS;
  show('#timer', 0); show('#end', 0); stage?.stop(); marks(); $('#pos').textContent = '';
  $('#body').replaceChildren(el('div', { className: 'sheet' }, el('div', { className: 'res' }, el('h1', { className: exam ? pass ? 'y' : 'n' : '', tabIndex: -1, textContent: exam ? pass ? 'Экзамен сдан' : 'Экзамен не сдан' : 'Пройдено' }), el('b', { textContent: `${ok} из ${n}` }),
    el('p', { textContent: exam ? `Для сдачи нужно ${PASS} верных ответа из ${N}. Вы потратили ${mmss(s.done - s.t0)}.` : bad.length ? 'Ошибки сохранены, их можно повторить отдельно с главной.' : 'Ни одной ошибки.' }))),
    bad.length ? el('div', { className: 'sheet miss', style: 'margin-top:1.25rem' }, el('h3', { textContent: 'Разобрать ошибки' }), ...bad.map(k => el('button', { onclick: () => { s.i = k; s.view = 1; draw(); } }, el('b', { textContent: k + 1 }), el('span', { textContent: byId.get(s.ids[k]).q, lang: st.lang })))) : '');
  $('#acts').replaceChildren(btn('На главную', 'gray', leave), btn(exam ? 'Новый экзамен' : 'Ещё раз', '', () => exam ? start('exam', examIds(), 'Экзамен') : start(s.kind, s.ids, s.title, s.ref)));
  scrollTo(0, 0); $('.res h1').focus({ preventScroll: true });
}
function leave() { st.ses = null; save(); home(); }

// заучивание
function card() {
  const s = S(); $('#pos').textContent = `${Math.min(s.i + 1, s.total)} / ${s.total}`; bar(s.i / s.total); $('#body').dataset.key = '';
  if (!s.ids.length) {
    stage?.stop(); if (!s.done) { s.done = 1; save(); }
    $('#body').replaceChildren(el('div', { className: 'res' }, el('h1', { textContent: 'Карточки пройдены', tabIndex: -1 }), el('b', { textContent: s.total }), el('p', { textContent: `${s.miss ? `Нажали «Не помню»: ${s.miss}. ` : ''}Новые карточки вернутся завтра, знакомые позже: через 3, 7, 14 и 30 дней.` })));
    return $('#acts').replaceChildren(btn('На главную', 'gray', leave), btn('Ещё карточки', '', startCards));
  }
  const q = byId.get(s.ids[0]), f = el('div', { className: 'faces' });
  const front = el('div', { className: 'face f' }, el('h1', { className: 'q', textContent: q.q, lang: st.lang }), ...media(q));
  const back = el('div', { className: 'face b', inert: true }, el('p', { className: 'asked', textContent: q.q, lang: st.lang }), el('h2', { className: 'q', textContent: q.o[q.c], lang: st.lang }), el('div', { className: 'why' }, el('p', { textContent: q.e, lang: st.lang }), q.r ? el('small', { textContent: 'Правила: ' + q.r }) : null));
  f.append(front, back); $('#body').replaceChildren(el('div', { className: 'flip' }, f)); run(); scrollTo(0, 0); shown = false;
  const flip = () => { if (shown) return; shown = true; f.classList.add('back'); front.inert = true; back.inert = false; scrollTo(0, 0); $('#acts').replaceChildren(btn('Не помню', 'red', () => rate(0)), btn('Помню', 'green', () => rate(1))); $('#acts').lastChild.focus({ preventScroll: true }); };
  $('#acts').replaceChildren(btn('Показать ответ', '', flip)); front.onclick = e => { if (!e.target.closest('.ctl')) flip(); };
}
function rate(ok) {
  const s = S(), id = s.ids.shift(), lvl = st.box[id]?.[0] || 0;
  if (ok) { const n = Math.min(STEPS.length, lvl + 1); st.box[id] = [n, Date.now() + STEPS[n - 1] * DAY - 36e5 * 4]; s.i++; }
  else { st.box[id] = [0, Date.now()]; s.miss++; s.ids.splice(Math.min(5, s.ids.length), 0, id); }
  save(); draw();
}

function tick() { const s = S(); if (view !== 'quiz' || !s || s.kind !== 'exam' || s.done) return; const ms = s.end - Date.now(); $('#timer').textContent = mmss(ms); $('#timer').classList.toggle('late', ms < 3e5); if (ms <= 0) finish(); }
setInterval(tick, 500);

// тема: выбор человека важнее системного
const dark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
const paint = () => { const d = dark(), b = $('#theme'); b.dataset.dark = d ? 1 : 0; b.title = b.ariaLabel = d ? 'Включить светлую тему' : 'Включить тёмную тему'; };
$('#theme').onclick = () => { st.theme = dark() ? 'light' : 'dark'; document.documentElement.dataset.theme = st.theme; save(); paint(); };
if (st.theme) document.documentElement.dataset.theme = st.theme;
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint); new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); paint();
const go = { exam: () => start('exam', examIds(), 'Экзамен'), cards: startCards, wrong: () => start('wrong', shuffle(wrongs()).slice(0, N), 'Работа над ошибками'), learn: () => { const n = nextTicket(); start('ticket', ticket(n), 'Билет ' + (n + 1), n); } };
$('#home').addEventListener('click', e => go[e.target.closest('[data-go]')?.dataset.go]?.());
$('#end').onclick = ask;
$('#exit').onclick = () => { const s = S(); if (!s || s.done || s.kind === 'cards' || s.ans.every(a => a == null)) leave(); else dialog(s.kind === 'exam' ? 'Прервать экзамен?' : 'Выйти?', s.kind === 'exam' ? 'Результат не сохранится.' : 'Этот подход не сохранится, но ошибки останутся в списке для повторения.', 'Продолжить', 'Выйти', leave, 1); };
$('#dlg-no').onclick = () => $('#dlg').close();
$('#reset').onclick = () => dialog('Стереть прогресс?', 'Удалятся результаты билетов, экзаменов, ошибки и карточки. Вернуть их будет нельзя.', 'Оставить', 'Стереть', () => { st = { ...blank(), lang: st.lang }; save(); home(); }, 1);
document.querySelectorAll('[name=lang]').forEach(r => r.onchange = async () => { $('#count').textContent = 'Загружаю…'; try { await setLang(r.value); save(); const y = scrollY; home(); scrollTo(0, y); } catch { $('#count').textContent = 'Не загрузилось. Проверьте интернет и выберите язык ещё раз.'; document.querySelector(`[name=lang][value=${st.lang}]`).checked = true; } });
addEventListener('keydown', e => {
  if (view !== 'quiz' || $('#dlg').open || e.ctrlKey || e.metaKey || e.altKey) return; const s = S();
  if (s.kind === 'cards') { if (shown && e.key === '1') rate(0); else if (shown && e.key === '2') rate(1); return; }
  if (s.done && !s.view) return; if (/^[1-6]$/.test(e.key)) document.querySelectorAll('.op')[e.key - 1]?.click();
  if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1);
});

(async () => {
  try { [meta] = await Promise.all([get('data/meta.json'), setLang(st.ses?.lang || (st.lang === 'kk' ? 'kk' : 'ru'))]); }
  catch { $('#load').textContent = 'Вопросы не загрузились. Проверьте интернет и обновите страницу.'; return; }
  scenes = get('data/scenes.json').then(a => new Map(a.map(x => [x.id, x]))); scenes.catch(() => {});
  if (st.ses && !st.ses.ids.every(id => byId.has(id))) st.ses = null;
  for (const id in st.box) if (id.startsWith('sign-')) delete st.box[id];
  if (!st.ses) home();
  try { const [{ createStage }, c] = await Promise.all([import('./stage.js'), Promise.all([get('data/clips.json'), get('data/deco.json')])]); clips = new Map(c.flat().map(x => [x.id, x])); stage = createStage(meta); }
  catch (e) { console.warn('3D недоступно', e); document.body.classList.add('nogl'); }
  if (view === 'home' && !st.ses) stage?.hero($('#car')).then(() => stage.ready()).catch(() => document.body.classList.add('nogl')); else if (view === 'home') open(); else { $('#body').dataset.key = ''; draw(); }
})();
