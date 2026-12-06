'use strict';
/* ===== core: namespace, DOM helpers, state, saving, spaced repetition, metrics, router ===== */
const App = {
  kb: null, cards: [], scenarios: [], markers: [], cats: {}, byId: new Map(), items: new Map(),
  views: {}, ui: {}, caps: {}, state: null, mapSrc: 'map.jpg', current: null, cleanup: null,
};
const SVGNS = 'http://www.w3.org/2000/svg';

/* ----- interface language: English or Chinese. Kept per device, outside the synced state, and read once at load:
   switching reloads the page because the training content is a separate file per language. ----- */
const UI_KEY = 'sccb.ui';
const UI_LANG = (() => {
  let v = null; try { v = localStorage.getItem(UI_KEY); } catch (e) { /* ignore */ }
  if (v === 'zh' || v === 'en') return v;
  const q = /[?&]ui=(zh|en)\b/.exec(location.search || ''); if (q) return q[1];
  return /^zh\b/i.test(navigator.language || '') ? 'zh' : 'en';
})();
const ZH = UI_LANG === 'zh';
const ZH_UI = typeof SCCB_ZH === 'object' && SCCB_ZH ? SCCB_ZH : {};
/* T('English text with {n}', { n: 3 }): the English text is the key. Without a translation the English text is shown. */
function T(str, vars) {
  let o = ZH && Object.prototype.hasOwnProperty.call(ZH_UI, str) ? ZH_UI[str] : str;
  if (vars) o = String(o).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return o;
}
/* TN: the same, but the values may be DOM nodes. Returns a list of text and nodes to pass to h() as children. */
function TN(str, vars) {
  const o = ZH && Object.prototype.hasOwnProperty.call(ZH_UI, str) ? ZH_UI[str] : str;
  return String(o).split(/(\{\w+\})/).map(part => { const m = /^\{(\w+)\}$/.exec(part); return m && vars && m[1] in vars ? vars[m[1]] : part; }).filter(x => x !== '');
}
function setUiLang(L) { try { localStorage.setItem(UI_KEY, L); } catch (e) { /* ignore */ } location.reload(); }
const langButton = () => h('button', { class: 'chip lang-btn', type: 'button', lang: ZH ? 'en' : 'zh', 'aria-label': ZH ? 'Switch to English' : '切换到中文', onclick: () => setUiLang(ZH ? 'en' : 'zh') }, ZH ? 'English' : '中文');
/* names of places: the learner's own choice once they made one; before that, Chinese names in the Chinese interface */
const nameLang = () => (ZH && !(App.state.at && App.state.at.lang) ? 'zh' : App.state.settings.lang);
function addKids(el, kids) {
  for (const c of kids) {
    if (c == null || c === false || c === true) continue;
    if (Array.isArray(c)) addKids(el, c); else el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
function mkEl(ns, tag, attrs, kids) {
  const el = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') { for (const p in v) if (v[p] != null) el.style.setProperty(p, v[p]); }
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  return addKids(el, kids);
}
const h = (tag, attrs, ...kids) => mkEl(null, tag, attrs, kids);
const s = (tag, attrs, ...kids) => mkEl(SVGNS, tag, attrs, kids);
const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
const clone = o => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, n) => shuffle(a).slice(0, n);
const median = a => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const fmtClock = ms => { const t = Math.max(0, Math.round(ms / 1000)); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
const fmtK = n => (n == null || isNaN(n) ? '–' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : Math.abs(n) >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)));
const dayKey = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), ms))]);

function icon(name) {
  const P = {
    today: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z',
    atlas: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
    train: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l8-8M17 3h4v4',
    raid: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    playbook: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zM5 17a3 3 0 0 1 3-3h11M9 8h6',
    coach: 'M4 5h16v11H9l-5 4V5zM8 9h8M8 12h5',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
  };
  return s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: P[name] || P.more }));
}
function toast(msg, ms = 2600) {
  const t = document.getElementById('toast'); if (!t) return;
  t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
}

/* ----- names in the chosen language ----- */
function nm(p) {
  if (!p) return '?';
  const L = nameLang();
  if (L === 'zh') return p.zh || p.en || p.name || '?';
  if (L === 'en' || !p.zh) return p.en || p.name || p.zh || '?';
  return (p.en || p.name) + ' ' + p.zh;
}
function nmNode(p) {
  const L = nameLang();
  if (!p) return document.createTextNode('?');
  if (L === 'zh') return document.createTextNode(p.zh || p.en || '?');
  if (L === 'en' || !p.zh) return document.createTextNode(p.en || p.zh || '?');
  return h('span', null, p.en || '', h('span', { class: 'zh', lang: 'zh' }, p.zh));
}
function slangOf(p) { return p && p.slang && p.slang.length ? p.slang.filter(Boolean).join(' / ') : ''; }
/* one short name for a map label or a chip: Chinese in Chinese mode, else English */
const nm1 = p => (!p ? '' : nameLang() === 'zh' ? p.zh || p.en || '' : p.en || p.zh || '');
/* a spawn on the map: the short callout players use, or its English name when names are set to English */
const spawnTag = p => (nameLang() === 'en' ? p.en : (p.slang && p.slang[0]) || nm1(p));
function confDots(conf) {
  const n = conf === 'high' ? 3 : conf === 'medium' ? 2 : 1;
  return h('span', { class: 'conf' + (n === 1 ? ' low' : ''), title: T(n === 1 ? 'Source confidence: {c}. Check it in game.' : 'Source confidence: {c}', { c: T(conf || 'low') }) },
    [0, 1, 2].map(i => h('i', { class: i < n ? 'on' : '' })));
}
const ref = id => App.byId.get(id) || null;
const refName = id => { const r = ref(id); return r ? nm(r) : id || ''; };

/* ----- state ----- */
const LS_KEY = 'sccb.state.v1';
const MAIN_KEYS = ['settings', 'timings', 'facts', 'plan', 'bench', 'ai', 'at'];
const LOCAL_SETTINGS = ['sessionLen', 'audio', 'audioLang', 'rd']; /* per device: never taken from, or sent to, the account copy */
const HIST_KEEP = { sn: 200, other: 400 };
const DEV = (() => { try { let d = localStorage.getItem('sccb.dev'); if (!d) { d = Math.random().toString(36).slice(2, 8); localStorage.setItem('sccb.dev', d); } return d; } catch (e) { return 'm' + Math.random().toString(36).slice(2, 7); } })();
const defState = () => ({
  v: 1,
  settings: { lang: 'both', sessionLen: 10, audio: false, audioLang: 'en', nextStage: false, loose: false, rd: [] },
  srs: {}, hist: [], raids: [], timings: {}, facts: {},
  plan: { stage: 1, days: {}, gates: {}, mission: null, done: {} },
  bench: {}, ai: { scen: [], cut: 0 }, at: { settings: 0, lang: 0, nextStage: 0, loose: 0, stage: 0, mission: 0 }, mainAt: 0, srsAt: 0,
  sv: 3, /* schedule version: 3 = scenarios on their own, longer steps */
});
/* Scenario records written before version 3 counted their steps on the fact ladder (1 min, 10 min, 1 h, 6 h, 1 d ...). On the scenario ladder
   (6 h, 1 d, 3 d ...) the same number would mean a gap three steps longer, so old records move down three steps. */
function oldScenSteps(items) { for (const id in items) { const r = items[id]; if (id.startsWith('sn:') && r && typeof r.s === 'number') r.s = clamp(r.s - 3, 0, 5); } }
const SHARED_SETTINGS = ['lang', 'nextStage', 'loose']; /* each follows the learner across devices on its own, newest change wins */
/* keep only values of the right kind: a damaged or hand-edited copy must never stop the app from loading */
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const sameKind = (v, d) => (Array.isArray(d) ? Array.isArray(v) : isObj(d) ? isObj(v) : d === null ? true : typeof v === typeof d);
/* A schedule record that another version or a damaged copy wrote: a step off the ladder or a missing answer time must not end in a broken due date.
   Returns true when it had to repair something. */
function saneRec(id, r) {
  let ch = false; const top = (id.startsWith('sn:') ? SSTEPS : STEPS).length - 1;
  if (typeof r.s !== 'number' || !isFinite(r.s) || r.s < 0) { r.s = 0; ch = true; } else if (r.s > top) { r.s = top; ch = true; }
  if (typeof r.t !== 'number' || !isFinite(r.t)) { r.t = Math.min(r.d, Date.now()) - 60e3; ch = true; }
  return ch;
}
function cleanState(o) {
  const d = defState(); let bad = false;
  if (!isObj(o)) return [d, true];
  for (const k in d) { if (o[k] === undefined) continue; if (sameKind(o[k], d[k])) d[k] = o[k]; else bad = true; }
  const sub = (key, base) => { const out = Object.assign({}, base); for (const k in d[key]) { if (!(k in base) || sameKind(d[key][k], base[k])) out[k] = d[key][k]; else bad = true; } d[key] = out; };
  sub('settings', defState().settings); sub('plan', defState().plan); sub('ai', defState().ai); sub('at', defState().at);
  const n0 = d.raids.length + d.hist.length;
  d.raids = d.raids.filter(r => isObj(r) && typeof r.id === 'string' && /^[\w-]{1,40}$/.test(r.id) && typeof r.t === 'number');
  for (const r of d.raids) { for (const k of ['minute', 'haul', 'cost', 'kills', 'u']) if (r[k] != null && typeof r[k] !== 'number') { const x = Number(r[k]); r[k] = isFinite(x) ? x : null; bad = true; } if (r.at != null && !(Array.isArray(r.at) && r.at.length === 2 && r.at.every(x => typeof x === 'number' && isFinite(x)))) { r.at = null; bad = true; } }
  for (const k of ['timings', 'bench']) for (const id in d[k]) if (!Array.isArray(d[k][id])) { delete d[k][id]; bad = true; }
  for (const k of ['facts']) for (const id in d[k]) if (!isObj(d[k][id])) { delete d[k][id]; bad = true; }
  for (const k of ['days', 'gates', 'done']) if (!isObj(d.plan[k])) { d.plan[k] = {}; bad = true; }
  d.hist = d.hist.filter(x => isObj(x) && typeof x.id === 'string' && typeof x.t === 'number');
  for (const id in d.srs) if (!isObj(d.srs[id]) || typeof d.srs[id].d !== 'number' || !isFinite(d.srs[id].d)) { delete d.srs[id]; bad = true; }
  if (o.sv !== 3) oldScenSteps(d.srs); d.sv = 3;
  for (const id in d.srs) if (saneRec(id, d.srs[id])) bad = true;
  d.settings.rd = (d.settings.rd || []).filter(x => typeof x === 'number' && isFinite(x)).slice(-30);
  d.ai.scen = d.ai.scen.filter(x => isObj(x) && typeof x.id === 'string' && Array.isArray(x.options));
  if (typeof d.plan.stage !== 'number' || !(d.plan.stage >= 1 && d.plan.stage <= 9)) { d.plan.stage = 1; bad = true; } else d.plan.stage = Math.round(d.plan.stage);
  if (d.plan.mission != null && typeof d.plan.mission !== 'string') d.plan.mission = null;
  if (d.raids.length + d.hist.length !== n0) bad = true;
  return [d, bad];
}
function loadLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      let o = null; try { o = JSON.parse(raw); } catch (e) { o = null; }
      if (o && o.v === 1) { const [d, bad] = cleanState(o); if (bad) try { localStorage.setItem(LS_KEY + '.damaged', raw); } catch (e) { /* ignore */ } return d; }
      if (!o) try { localStorage.setItem(LS_KEY + '.damaged', raw); } catch (e) { /* ignore */ }
    }
  } catch (e) { /* storage blocked: run in memory */ }
  return defState();
}
/* marks that must survive a merge between devices carry their own time: { v, t } */
const on = x => !!(x && (x === true || x.v));
const factOf = id => { const f = App.state.facts[id]; return f && f.v ? f : null; };
const tvals = a => (a || []).map(x => (typeof x === 'number' ? x : x.v));
const sigOf = st => ({ lang: String(st.settings.lang), nextStage: String(!!st.settings.nextStage), loose: String(!!st.settings.loose), stage: String(st.plan.stage), mission: String(st.plan.mission) });
/* a new stamp is always later than the one it replaces, even if this device's clock once ran ahead */
const tick = prev => Math.max(Date.now(), (typeof prev === 'number' && isFinite(prev) ? prev : 0) + 1);
/* a mark that must survive a merge: { v, t } with an optional answer */
function setMark(map, key, v, a) { const o = map[key]; map[key] = a ? { v, t: tick(o && o.t), a } : { v, t: tick(o && o.t) }; return map[key]; }
/* stamps from another copy that lie more than a day ahead of this clock are treated as "now": a wrong clock or a damaged file must not win for ever */
function saneStamps(o, depth) {
  if (!o || typeof o !== 'object' || (depth || 0) > 6) return o; const lim = Date.now() + 864e5;
  for (const k in o) { const v = o[k]; if (typeof v === 'number') { if ((k === 't' || k === 'u' || k === 'mainAt' || k === 'srsAt' || k === 'cut') && v > lim) o[k] = Date.now(); } else if (v && typeof v === 'object') { if (k === 'at' && !Array.isArray(v)) { for (const a in v) if (typeof v[a] === 'number' && v[a] > lim) v[a] = Date.now(); } else saneStamps(v, (depth || 0) + 1); } }
  return o;
}
function saveLocal() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(App.state)); if (App.noLocal) { App.noLocal = false; Sync.set(Sync.status); } }
  catch (e) {
    /* storage full or blocked (private mode): the progress lives only in this tab, so say so once and keep the status honest */
    if (!App.noLocal) { App.noLocal = true; Sync.set(Sync.status); toast(T('This browser is not storing your progress (storage is full or blocked). Make a backup on the Log page before you close this tab.'), 9000); }
  }
}
function saveMain() {
  const st = App.state, now = Date.now(), sg = sigOf(st);
  for (const k in sg) if (App.sig && App.sig[k] !== sg[k]) st.at[k] = tick(st.at[k]); /* stamp the choices where the newest one wins */
  App.sig = sg; st.mainAt = now; saveLocal(); Sync.mark('main');
}
function saveSrs() { App.state.srsAt = Date.now(); saveLocal(); Sync.mark('srs'); }
/* the learner's mark for a record; a card that states one of the first-check facts shares that fact's mark */
const markKey = o => (o && (o.fact || o.id)) || '';
/* a first contact: "first minute" + its note -> "First minute. Note" */
function whenNote(c) { const s = [c.when, c.note].filter(Boolean).join('. '); return s ? s[0].toUpperCase() + s.slice(1) : ''; }
function saveRaid(r) { r.u = tick(r.u); saveLocal(); Sync.mark('raid:' + r.id); }
function markFact(id, v, a) { setMark(App.state.facts, id, v, a); saveMain(); buildItems(); }
/* how often a mission was flown: counted per device, so two devices add up */
const doneOf = x => (typeof x === 'number' ? { old: x } : isObj(x) ? x : {});
const doneCount = id => { const o = doneOf((App.state.plan.done || {})[id]); let n = 0; for (const k in o) n += o[k] || 0; return n; };
function doneAdd(id) { const d = App.state.plan.done = App.state.plan.done || {}; const o = doneOf(d[id]); o[DEV] = (o[DEV] || 0) + 1; d[id] = o; }
/* Facts the research could not confirm for the current version. Cards and scenarios built on them wait on the scouting list
   (Playbook, Check in game) and enter the drills only when the learner has confirmed or corrected them in a raid. */
const unconfirmed = o => !!(o && o.id && (o.verify || o.conf === 'low'));
const waits = o => { if (!unconfirmed(o) || App.state.settings.loose) return false; const f = App.state.facts[markKey(o)]; return !(f && (f.v === 'ok' || (f.v === 'wrong' && f.a))); };
function checkList() {
  const kb = App.kb; const facts = (kb.meta.facts || []).filter(f => f.id).map(f => ({ id: f.id, title: f.k, body: [f.v], conf: f.conf, verify: f.verify, cards: App.cards.filter(c => c.fact === f.id) }));
  return [...facts, ...kb.areas, ...kb.spawns, ...kb.extracts, ...kb.keys, ...kb.threats, ...kb.events, ...kb.mechanics, ...App.cards.filter(c => !c.fact), ...App.scenarios].filter(unconfirmed);
}
/* study time is counted per device so that two devices add up instead of overwriting each other */
const normDay = d => { d = d || {}; return { blocks: d.blocks || {}, by: d.by || (d.min || d.ans ? { old: [d.min || 0, d.ans || 0] } : {}), min: d.min || 0, ans: d.ans || 0 }; };
function sumDay(d) { let m = 0, n = 0; for (const k in d.by) { m += d.by[k][0] || 0; n += d.by[k][1] || 0; } d.min = Math.round(m * 10) / 10; d.ans = n; return d; }
function addStudy(ms, answers, quiet) {
  if (!(ms > 0) && !answers) return;
  const days = App.state.plan.days, day = dayKey(); const d = days[day] = normDay(days[day]);
  const me = d.by[DEV] || [0, 0]; d.by[DEV] = [Math.round((me[0] + Math.max(0, ms) / 60000) * 100) / 100, me[1] + (answers || 0)];
  sumDay(d);
  /* during a session the count is written after every answer, so a closed tab loses nothing; the upload waits for the slow timer */
  if (quiet) { App.state.mainAt = Date.now(); saveLocal(); Sync.mark('main', 8000); } else saveMain();
}

/* ----- merging two copies of the progress (this device and the account copy, or a backup): nothing that only one side has is dropped ----- */
const newerT = (a, b) => ((b && b.t) || 0) > ((a && a.t) || 0);
const pickT = (a, b) => (newerT(a, b) ? b : a !== undefined ? a : b);
const mergeMap = (a, b, f) => { const o = {}; for (const k of [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].sort()) o[k] = f((a || {})[k], (b || {})[k]); return o; };
function unionTV(a, b, cap) {
  const m = new Map();
  for (const x of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) { const o = typeof x === 'number' ? { t: 0, v: x } : x; if (o && typeof o.v === 'number') m.set((o.t || 0) + ':' + o.v, o); }
  const out = [...m.values()].sort((x, y) => (x.t || 0) - (y.t || 0) || x.v - y.v);
  return out.length > cap ? out.slice(-cap) : out;
}
function mergeDay(a, b) {
  a = normDay(a); b = normDay(b);
  return sumDay({ blocks: mergeMap(a.blocks, b.blocks, pickT), by: mergeMap(a.by, b.by, (x, y) => [Math.max((x && x[0]) || 0, (y && y[0]) || 0), Math.max((x && x[1]) || 0, (y && y[1]) || 0)]) });
}
function mergeMain(L, R) {
  const D = defState(); L = L || {}; R = R || {};
  const la = Object.assign({}, D.at, L.at), ra = Object.assign({}, D.at, R.at);
  const ls = Object.assign({}, D.settings, L.settings), rs = Object.assign({}, ls, R.settings);
  /* each shared setting is decided on its own stamp; a copy from before per-setting stamps falls back to its one stamp for all three */
  const sAt = (a, k) => Math.max(a[k] || 0, a.settings || 0); const settings = Object.assign({}, ls), at = { settings: Math.max(la.settings, ra.settings), stage: Math.max(la.stage, ra.stage), mission: Math.max(la.mission, ra.mission) };
  for (const k of SHARED_SETTINGS) { if (sAt(ra, k) > sAt(la, k)) settings[k] = rs[k]; at[k] = Math.max(la[k] || 0, ra[k] || 0); }
  const lp = Object.assign({}, D.plan, L.plan), rp = Object.assign({}, D.plan, R.plan);
  const cut = Math.max((L.ai && L.ai.cut) || 0, (R.ai && R.ai.cut) || 0); const sc = new Map();
  for (const x of [...((R.ai && R.ai.scen) || []), ...((L.ai && L.ai.scen) || [])]) if (x && x.id && (x.t || 1) > cut) sc.set(x.id, x);
  return {
    settings,
    timings: mergeMap(L.timings, R.timings, (a, b) => unionTV(a, b, 40)),
    facts: mergeMap(L.facts, R.facts, pickT),
    plan: { stage: (ra.stage > la.stage ? rp.stage : lp.stage) || 1, mission: (ra.mission > la.mission ? rp.mission : lp.mission) || null,
      days: mergeMap(lp.days, rp.days, mergeDay), gates: mergeMap(lp.gates, rp.gates, pickT), done: mergeMap(lp.done, rp.done, (a, b) => mergeMap(doneOf(a), doneOf(b), (x, y) => Math.max(x || 0, y || 0))) },
    bench: mergeMap(L.bench, R.bench, (a, b) => unionTV(a, b, 200)),
    ai: { cut, scen: [...sc.values()].sort((a, b) => (a.t || 0) - (b.t || 0)).slice(-60) },
    at,
  };
}
const canon = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, x) => { a[x] = v[x]; return a; }, {}) : v));
const mainPart = st => { const d = {}; for (const k of MAIN_KEYS) d[k] = st[k]; return d; };
function cloudMain(st) { const d = clone(mainPart(st)); for (const k of LOCAL_SETTINGS) delete d.settings[k]; return d; }
/* fold another copy into this device's state; returns [this device changed, the other copy lacks something] */
function foldMain(R) {
  R = mainPart(cleanState(Object.assign({}, saneStamps(clone(R || {})), { v: 1, sv: 3, srs: {}, hist: [], raids: [] }))[0]);
  const st = App.state; const before = canon(mainPart(st));
  const mg = mergeMain(st, R); for (const k of MAIN_KEYS) st[k] = mg[k]; App.sig = sigOf(st);
  return [canon(mainPart(st)) !== before, canon(cloudMain(st)) !== canon(cloudMain(mergeMain(R, R)))];
}
const hk = x => x.id + '@' + x.t;
function capHist(a) {
  let sn = 0, ot = 0; const keep = [];
  for (let i = a.length - 1; i >= 0; i--) { const x = a[i]; if (!x || !x.id) continue; if (x.id.startsWith('sn:') ? sn++ < HIST_KEEP.sn : ot++ < HIST_KEEP.other) keep.push(x); }
  return keep.reverse();
}
function foldSrs(R) {
  R = saneStamps(clone(R || {}));
  if (isObj(R.items) && R.sv !== 3) oldScenSteps(R.items); /* a copy written by an older version of the page */
  const st = App.state; let ch = false, push = false; const ri = isObj(R.items) ? R.items : {}, rh = (Array.isArray(R.hist) ? R.hist : []).filter(x => isObj(x) && typeof x.id === 'string' && typeof x.t === 'number');
  for (const id in ri) { const a = st.srs[id], b = ri[id]; if (isObj(b) && typeof b.d === 'number' && isFinite(b.d) && (!a || (b.t || 0) > (a.t || 0))) { st.srs[id] = clone(b); saneRec(id, st.srs[id]); ch = true; } }
  for (const id in st.srs) { const b = ri[id]; if (!b || (st.srs[id].t || 0) > (b.t || 0)) { push = true; break; } }
  const u = new Map(); for (const x of rh) u.set(hk(x), x); for (const x of st.hist) u.set(hk(x), x);
  const merged = capHist([...u.values()].sort((a, b) => a.t - b.t)); const sig = a => a.map(hk).join('|'); const sm = sig(merged);
  if (sm !== sig(st.hist)) { st.hist = merged; ch = true; }
  if (sm !== sig(capHist(rh))) push = true;
  return [ch, push];
}

/* ----- account sync (db capability), local-first: every upload reads the account copy, merges, then writes ----- */
const SYNC_TEXT = { local: T('Saved on this device'), syncing: T('Syncing…'), cloud: T('Synced to your account'), error: T('Sync paused. Saved on this device'), nosave: T('Not saved: browser storage is full or blocked') };
/* what the status line may claim: "saved on this device" only while the browser really stores it */
const syncShown = sv => (App.noLocal && (sv === 'local' || sv === 'error') ? 'nosave' : sv);
const Sync = {
  status: 'local', db: null, base: null, ready: false, dirty: new Set(), timer: null, dueAt: 0, busy: false, tries: 0, pulledAt: 0,
  set(sv) {
    this.status = sv; const shown = syncShown(sv);
    document.querySelectorAll('.sync').forEach(e => { e.dataset.s = shown === 'nosave' ? 'error' : shown; const t = e.querySelector('span'); if (t) t.textContent = SYNC_TEXT[shown]; });
  },
  async init() {
    try {
      if (!window.claude || typeof window.claude.use !== 'function') return;
      if (!this.db) {
        const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
        if (!db || !user) return;
        const uid = await user.id();
        if (!uid) return;
        this.db = db; this.base = 'data/users/' + uid;
      }
      this.set('syncing');
      const main = this.db.doc(this.base + '/main'), srs = this.db.doc(this.base + '/srs');
      const [m, sr] = await withTimeout(Promise.all([main.get(), srs.get()]), 15000);
      const raidDocs = await withTimeout(this.readRaids(main.collection('raids')), 30000);
      /* everything is folded in one synchronous step, so a read that fails half-way never leaves a half-merged state */
      const st = App.state; let changed = false, mainChanged = false;
      if (m.exists) { const [c, p] = foldMain(m.data()); mainChanged = c; changed = c; if (p) this.dirty.add('main'); } else if (st.mainAt) this.dirty.add('main');
      const [c2, p2] = foldSrs(sr.exists ? sr.data() : null); if (c2) changed = true; if (p2) this.dirty.add('srs');
      const have = new Map(st.raids.map(r => [r.id, r])); const seen = new Set();
      for (const r0 of raidDocs) {
        const r = saneStamps(clone(r0)); if (!isObj(r) || typeof r.id !== 'string' || typeof r.t !== 'number') continue;
        seen.add(r.id); const a = have.get(r.id);
        if (!a) { st.raids.push(r); changed = true; } else if ((r.u || 0) > (a.u || 0)) { Object.assign(a, r); changed = true; } else if ((a.u || 0) > (r.u || 0)) this.dirty.add('raid:' + a.id);
      }
      for (const r of st.raids) if (!seen.has(r.id)) this.dirty.add('raid:' + r.id);
      st.raids.sort((a, b) => a.t - b.t);
      this.ready = true; this.tries = 0; this.pulledAt = Date.now(); this.set('cloud');
      if (changed) { saveLocal(); if (mainChanged) buildItems(); App.rerender(true); updateBadges(); }
      if (this.dirty.size) this.flushSoon(600);
    } catch (e) {
      console.warn('sync unavailable', e); this.set(this.db ? 'error' : 'local');
      /* three quick retries, then one every ten minutes for as long as the page stays open */
      if (this.db) { clearTimeout(this.retry); this.retry = setTimeout(() => { this.retry = null; this.init(); }, [30000, 120000, 300000][this.tries] || 600000); this.tries++; }
    }
  },
  /* the main document must stay under the store's 256 KiB limit: AI-written scenarios go first, then day records older than half a year */
  slim(doc) {
    const size = () => new TextEncoder().encode(JSON.stringify(doc)).length; const st = App.state; let cut = false;
    while (size() > 225000 && doc.ai && doc.ai.scen && doc.ai.scen.length) { const x = doc.ai.scen.shift(); doc.ai.cut = Math.max(doc.ai.cut || 0, x.t || 0); cut = true; }
    if (size() > 225000 && doc.plan && doc.plan.days) { const keep = Object.keys(doc.plan.days).sort().slice(-180); const d = {}; for (const k of keep) d[k] = doc.plan.days[k]; doc.plan.days = d; }
    if (cut) { st.ai.cut = doc.ai.cut; st.ai.scen = st.ai.scen.filter(x => (x.t || 1) > st.ai.cut); saveLocal(); buildItems(); }
    return doc;
  },
  /* raids are one document each; read them in pages of 1000, oldest first */
  async readRaids(col) {
    const out = [], seen = new Set(); let last = null;
    for (let page = 0; page < 25; page++) {
      const rs = await (last == null ? col.orderBy('t').limit(1000) : col.where('t', '>=', last).orderBy('t').limit(1000)).get(); let fresh = 0;
      for (const doc of rs.docs) { const r = doc.data(); if (!r || !r.id || seen.has(r.id)) continue; seen.add(r.id); out.push(r); fresh++; if (typeof r.t === 'number') last = r.t; }
      if (rs.docs.length < 1000 || !fresh || last == null) break;
    }
    return out;
  },
  mark(part, ms) { if (!this.db) return; this.dirty.add(part); this.flushSoon(ms || (part === 'srs' ? 8000 : 2500)); },
  flushSoon(ms) {
    const due = Date.now() + ms; if (this.timer && this.dueAt <= due) return; /* a waiting upload is never pushed further away */
    clearTimeout(this.timer); this.dueAt = due; this.timer = setTimeout(() => { this.timer = null; this.flush(); }, ms);
  },
  async flush() {
    if (!this.db || !this.ready || !this.dirty.size) return;
    if (this.busy) { this.flushSoon(1500); return; }
    this.busy = true; this.set('syncing');
    const parts = [...this.dirty]; this.dirty.clear();
    const st = App.state; let failed = false, pulled = false;
    for (const p of parts) {
      try {
        if (p === 'main') {
          const ref = this.db.doc(this.base + '/main'); const m = await ref.get(); let need = true;
          if (m.exists) { const [c, push] = foldMain(m.data()); if (c) { pulled = true; buildItems(); } need = push; }
          if (need) await ref.set(this.slim(Object.assign({ mainAt: st.mainAt }, cloudMain(st))));
        } else if (p === 'srs') {
          const ref = this.db.doc(this.base + '/srs'); const r = await ref.get();
          const [c, push] = foldSrs(r.exists ? r.data() : null); if (c) pulled = true;
          if (push) await ref.set(clone({ items: st.srs, hist: st.hist, at: st.srsAt, sv: 3 }));
        } else if (p.startsWith('raid:')) { const r = st.raids.find(x => x.id === p.slice(5)); if (r) await this.db.doc(this.base + '/main').collection('raids').doc(r.id).set(clone(r)); }
      } catch (e) { console.warn('sync write failed', p, e); failed = true; if (!e || e.code !== 'invalid_argument') this.dirty.add(p); }
    }
    if (pulled) { saveLocal(); updateBadges(); }
    this.busy = false; this.set(failed ? 'error' : 'cloud');
    if (this.dirty.size) this.flushSoon(failed ? 45000 : 2500);
  },
  /* tab hidden or closing: upload now; tab back after a while: pull what another device saved */
  wake(hidden) {
    if (hidden) { if (this.dirty.size) this.flush(); }
    else if (this.db && !this.ready) { if (!this.busy) { clearTimeout(this.retry); this.retry = null; this.tries = 0; this.init(); } } /* the first read failed: try again as soon as the learner is back */
    else if (this.ready && !this.busy && Date.now() - this.pulledAt > 600000) this.init();
  },
};

/* ----- spaced repetition: short steps for intensive study, then expanding days ----- */
const STEPS = [60e3, 600e3, 3600e3, 6 * 3600e3, 864e5, 3 * 864e5, 7 * 864e5, 16 * 864e5, 35 * 864e5];
/* Getting a new fact in: first test about 20 seconds after the study card, a confirming test two minutes after the first clean answer, then the steps above.
   Decisions run on their own, longer gaps: seen again within minutes, a scenario only tests whether you remember the answer. */
const FIRST_TEST = 20e3, CONFIRM = 120e3;
const SSTEPS = [6 * 3600e3, 864e5, 3 * 864e5, 7 * 864e5, 16 * 864e5, 35 * 864e5];
const FRESH_GAP = 3 * 864e5; /* a scenario answer counts toward the decision score on the first try, or when the last try is at least this old */
const SRS = {
  rec: id => App.state.srs[id],
  isNew: id => !App.state.srs[id],
  isDue: (id, now) => { const r = App.state.srs[id]; return !!r && r.d <= now; },
  mastered: id => { const r = App.state.srs[id]; return !!r && r.s >= 4 && r.g !== 0; },
  /* g: 0 wrong, 1 right but slow or unsure, 2 right and fast */
  grade(id, g, ms, counts) {
    const now = Date.now(); const scen = id.startsWith('sn:'); const r = App.state.srs[id] || { s: -1, n: 0, l: 0 };
    if (typeof r.s !== 'number' || !isFinite(r.s)) r.s = -1; r.s = Math.min(r.s, (scen ? SSTEPS : STEPS).length - 1); /* never a step off the ladder */
    /* asked before it was due (extra practice): a right answer leaves the schedule alone, so the card still comes due when it was going to, and climbs then.
       "counts" is set when the session itself pulled a card of the working set forward by less than half its gap. */
    const early = !counts && r.s >= 0 && r.d > now;
    const fresh = scen && (r.s < 0 || now - (r.t || 0) >= FRESH_GAP);
    if (scen) {
      /* a bad call returns after six hours, never in the same sitting; a best or playable first call returns the next day */
      if (g === 0) { r.s = 0; r.l++; r.d = now + SSTEPS[0]; }
      else if (!early) { r.s = clamp(g === 2 ? Math.max(r.s, 0) + 1 : Math.max(r.s, 1), 0, SSTEPS.length - 1); r.d = now + SSTEPS[r.s]; }
    } else if (g === 0) {
      /* a miss on a card that had reached the six-hour step or beyond drops two steps, not to the start: one relearning pass is enough */
      if (r.s >= 3) { r.s -= 2; r.q = 1; } else { r.s = 0; r.q = 0; }
      r.w = 0; r.l++; r.d = now + STEPS[0];
    }
    else if (early) r.d = Math.min(r.d, now + STEPS[r.s]);
    /* first right answer, fast or slow: confirm it two minutes later, before the ten-minute gap */
    else if (r.s <= 0 && !r.q) { r.s = 0; r.q = 1; r.w = 0; r.d = now + CONFIRM; }
    /* Right and fast: one step up. Right but slow for the second time running on one of the early steps: also one step up, so a slow reader is never stuck.
       From the six-hour step on only a fast answer climbs, so "mastered" still means right and fast. */
    else if (g === 2 || (r.w && r.s < 3)) { r.s = Math.min(Math.max(r.s, 0) + 1, STEPS.length - 1); r.q = 1; r.w = 0; r.d = now + STEPS[r.s]; }
    /* Right but slow: the same gap once more (w marks it). A slow answer is a weak one. In the scheduler simulation, cards moved up on a slow answer
       were missed about twice as often at the next gap as cards moved up on a fast one; one more pass at the same gap costs minutes, a miss costs the card. */
    else { r.s = Math.max(r.s, 0); r.w = 1; r.d = now + (r.s === 0 ? CONFIRM : STEPS[r.s]); }
    r.n++; r.t = tick(r.t); r.g = g; if (ms != null) r.ms = Math.round(ms);
    App.state.srs[id] = r;
    App.state.hist.push(scen ? { id, g, t: now, f: fresh ? 1 : 0 } : { id, g, t: now }); if (App.state.hist.length > 700) App.state.hist = capHist(App.state.hist);
    saveSrs();
  },
};

/* ----- drill items built from the content ----- */
const DECKS = [
  ['map', T('Map and callouts')], ['exits', T('Exits')], ['spawns', T('Spawns and first contact')], ['keys', T('Keycards')], ['rules', T('Raid rules')], ['loot', T('Loot and money')],
  ['threats', T('Bosses and AI')], ['mechanics', T('Combat mechanics')], ['operators', T('Operators')], ['carry', T('Carry craft')], ['glossary', T('Vocabulary')], ['decisions', T('Decisions')],
];
const DECK_NAME = Object.fromEntries(DECKS);
const factWrong = id => App.state.facts[id] && App.state.facts[id].v === 'wrong';
function buildItems() {
  const it = App.items; it.clear(); const k = App.kb;
  const put = o => it.set(o.id, o);
  const places = [...k.areas.map(a => ['area', a]), ...k.spawns.map(a => ['spawn', a]), ...k.extracts.map(a => ['exit', a])];
  for (const [kind, p] of places) {
    if (typeof p.x !== 'number' || typeof p.y !== 'number' || factWrong(p.id)) continue;
    put({ id: 'pt:' + p.id, type: 'point', deck: 'map', kind, ref: p, stage: 1 });
    put({ id: 'nm:' + p.id, type: 'name', deck: 'map', kind, ref: p, stage: 1 });
  }
  for (const e of k.extracts) if (e.cond && !factWrong(e.id)) put({ id: 'xc:' + e.id, type: 'exitcond', deck: 'exits', ref: e, stage: 1 });
  /* the opening picture: for every spawn, who reaches you first, and where each neighbour squad meets you (the first with stage 2, the others with stage 3) */
  for (const sp of k.spawns) {
    if (factWrong(sp.id)) continue;
    if (sp.contacts && sp.contacts.length && ref(sp.contacts[0].spawn)) put({ id: 'sc:' + sp.id, type: 'contact', deck: 'spawns', ref: sp, stage: 2 });
    (sp.contacts || []).forEach((c, j) => { const w = ref(c.where); if (ref(c.spawn) && w && typeof w.x === 'number') put({ id: 'mt:' + sp.id + ':' + j, type: 'meet', deck: 'spawns', ref: sp, c, stage: j === 0 ? 2 : 3 }); });
  }
  for (const ky of k.keys) if (ky.area && ref(ky.area) && !factWrong(ky.id)) put({ id: 'kd:' + ky.id, type: 'keydoor', deck: 'keys', ref: ky, stage: 2 });
  for (const c of App.cards) {
    const f = App.state.facts[markKey(c)]; const fixed = !!(f && f.v === 'wrong' && f.a);
    if ((factWrong(markKey(c)) && !fixed) || (c.ref && factWrong(c.ref)) || waits(c)) continue;
    /* a card the learner corrected in game teaches the learner's own answer, as a say-it-then-check card */
    const r = fixed ? Object.assign({}, c, { a: f.a, choices: null, why: T('Your own correction from the game. The guides said: {a}', { a: c.a }), verify: false, conf: 'high' }) : c;
    put({ id: 'cd:' + c.id, type: r.choices && r.choices.length ? 'mcq' : 'flash', deck: DECK_NAME[c.deck] ? c.deck : 'rules', ref: r, stage: c.stage || 1 });
  }
  for (const sc of App.scenarios.concat(App.state.ai.scen || [])) if (!factWrong(sc.id) && !waits(sc)) put({ id: 'sn:' + sc.id, type: 'scenario', deck: 'decisions', ref: sc, stage: sc.stage || 2 });
}

/* ----- metrics used by the plan, gates and dashboards ----- */
const Metrics = {
  deck(deck) {
    const now = Date.now(); const o = { total: 0, seen: 0, mastered: 0, due: 0, fresh: 0 };
    for (const i of App.items.values()) { if (deck && i.deck !== deck) continue; o.total++; const r = App.state.srs[i.id]; if (!r) { o.fresh++; continue; } o.seen++; if (SRS.mastered(i.id)) o.mastered++; if (r.d <= now) o.due++; }
    return o;
  },
  mastery(decks) { let t = 0, m = 0; for (const d of decks) { const x = this.deck(d); t += x.total; m += x.mastered; } return pct(m, t); },
  cardDecks() { return DECKS.map(d => d[0]).filter(d => !['map', 'exits', 'decisions'].includes(d)); },
  /* judgement, not memory: only first tries and repeats after three days or more count (answers from before this rule all count) */
  scenarioAcc(n = 40) { const hh = App.state.hist.filter(x => x.id.startsWith('sn:') && x.f !== 0).slice(-n); if (!hh.length) return null; return Math.round((100 * hh.reduce((a, x) => a + (x.g === 2 ? 1 : x.g === 1 ? 0.5 : 0), 0)) / hh.length); },
  scenarioCount() { return App.state.hist.filter(x => x.id.startsWith('sn:') && x.f !== 0).length; },
  raids() { return App.state.raids.filter(r => !r.del); },
  extractRate(n) { const rs = this.raids().slice(-n); if (!rs.length) return null; return pct(rs.filter(r => r.result === 'out').length, rs.length); },
  spawnsSeen() { return new Set(this.raids().map(r => r.spawn).filter(Boolean)).size; },
  exitsUsed() { return new Set(this.raids().filter(r => r.result === 'out' && r.exit).map(r => r.exit)).size; },
  mockCarryOk(n = 10) { const rs = this.raids().filter(r => r.squad === 'mock' || r.squad === 'client').slice(-n); return rs.filter(r => r.result === 'out' && r.clientOk && r.targetOk).length; },
  auto(key) {
    switch (key) {
      case 'first_checks': return (App.kb.meta.checkFirst || []).filter(id => factOf(id)).length;
      case 'map_mastery': return this.mastery(['map']);
      case 'exit_mastery': return this.mastery(['exits']);
      case 'card_mastery': return this.mastery(this.cardDecks());
      case 'scenario_acc': return this.scenarioCount() >= 20 ? this.scenarioAcc() : 0;
      case 'raids_logged': return this.raids().length;
      case 'spawns_seen': return this.spawnsSeen();
      case 'exits_used': return this.exitsUsed();
      case 'extract_rate20': return this.raids().length >= 20 ? this.extractRate(20) : 0;
      case 'mock_carry_ok10': return this.mockCarryOk(10);
      case 'stage_mastery': { let n = 0, m = 0; for (const i of App.items.values()) { if (i.type === 'scenario' || i.stage > App.state.plan.stage) continue; n++; if (SRS.mastered(i.id)) m++; } return pct(m, n); }
      case 'kpr20': { const rs = this.raids().filter(r => r.kills != null && r.squad !== 'mock' && r.squad !== 'client').slice(-20); /* a carry with a client has no kill target */ return rs.length >= 10 ? Math.round((10 * rs.reduce((x, r) => x + r.kills, 0)) / rs.length) / 10 : 0; }
      case 'lead_raids': return this.raids().filter(r => ['trio', 'mock', 'client'].includes(r.squad)).length;
      case 'mock_raids': return this.raids().filter(r => r.squad === 'mock' || r.squad === 'client').length;
      default: return null;
    }
  },
  gate(g) {
    if (g.auto) { const v = this.auto(g.auto); return { v, ok: v != null && v >= (g.target || 0), auto: true }; }
    return { v: null, ok: on(App.state.plan.gates[g.id]), auto: false };
  },
};

/* ----- router ----- */
const NAV = [['today', T('Today')], ['atlas', T('Atlas')], ['train', T('Train')], ['raid', T('Raid')], ['stats', T('Log')], ['playbook', T('Playbook')], ['coach', T('Coach')]];
function currentRoute() { const n = (location.hash || '').replace(/^#/, ''); return App.views[n] ? n : 'today'; }
App.go = name => { App.inSession = false; if (currentRoute() === name) App.render(); else location.hash = '#' + name; };
App.render = () => {
  const main = document.getElementById('main'); if (!main || !App.kb) return;
  if (App.cleanup) { try { App.cleanup(); } catch (e) { console.warn(e); } App.cleanup = null; }
  App.inSession = false; document.body.classList.remove('in-session');
  const name = currentRoute();
  if (App.current === 'raid' && name !== 'raid' && App.ui.editRaid) { App.ui.editRaid = null; App.ui.raidForm = null; } /* an unfinished edit never leaks into the next raid's form */
  const keep = focusKey(main); App.current = name;
  document.querySelectorAll('[data-nav]').forEach(a => { if (a.dataset.nav === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  clear(main);
  const wrap = h('div', { class: 'wrap' });
  main.append(topbar(), wrap);
  try { const c = App.views[name](wrap); if (typeof c === 'function') App.cleanup = c; }
  catch (e) { console.error(e); wrap.append(h('div', { class: 'empty' }, T('This view failed to draw: {e}', { e: e && e.message ? e.message : e }))); }
  updateBadges(); restoreFocus(main, keep);
};
/* keyboard focus survives a re-draw: the control is found again by its id, or by its place among its kind */
function focusKey(root) {
  const a = document.activeElement; if (!a || a === document.body || !root.contains(a)) return null;
  if (a.id) return { id: a.id };
  const sel = a.tagName.toLowerCase() + (a.classList[0] ? '.' + a.classList[0] : '');
  return { sel, i: [...root.querySelectorAll(sel)].indexOf(a), route: App.current };
}
function restoreFocus(root, k) {
  if (!k) return; let el = null;
  if (k.id) el = document.getElementById(k.id); else if (k.route === App.current && k.i >= 0) el = root.querySelectorAll(k.sel)[k.i];
  if (el && root.contains(el)) try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
}
App.rerender = soft => { if (App.inSession) return; if (soft && document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; App.render(); };
function topbar() {
  const sv = syncShown(Sync.status);
  return h('div', { class: 'topbar' },
    h('div', { class: 'brand' }, h('b', null, T('Space City')), h('span', null, T('Carry bootcamp'))),
    h('span', { class: 'sync small dim', 'data-s': sv === 'nosave' ? 'error' : sv }, h('i'), h('span', null, SYNC_TEXT[sv])),
    langButton());
}
function updateBadges() {
  const due = Metrics.deck(null).due;
  document.querySelectorAll('[data-due]').forEach(b => { b.textContent = due; b.hidden = !due; });
}
function buildShell() {
  const app = document.getElementById('app'); clear(app);
  const link = ([id, label]) => h('a', { href: '#' + id, 'data-nav': id }, icon(id), h('span', null, label), id === 'train' ? h('span', { class: 'badge', 'data-due': '', hidden: true }) : null);
  app.append(
    h('aside', { class: 'rail' },
      h('div', { class: 'brand' }, h('b', null, T('Space City')), h('span', null, T('Carry bootcamp'))),
      h('nav', { class: 'nav', 'aria-label': T('Sections') }, NAV.map(link)),
      h('div', { class: 'rail-foot' },
        h('span', { class: 'sync', 'data-s': 'local' }, h('i'), h('span', null, SYNC_TEXT.local)),
        h('span', { id: 'asof' }),
        langButton())),
    h('main', { id: 'main', class: 'main', tabindex: '-1' }, h('div', { class: 'loading' }, T('Loading the map and the drill bank…'))),
    /* phones: every section one tap away (a "More" tab used to hide three of them behind the Log) */
    h('nav', { class: 'tabs', 'aria-label': T('Sections') },
      NAV.map(([id, label]) => h('a', { href: '#' + id, 'data-nav': id, 'aria-label': label }, icon(id), id === 'playbook' ? T('Book') : label, id === 'train' ? h('span', { class: 'badge', 'data-due': '', hidden: true }) : null))));
  /* a link to the section that is already in the address bar fires no hashchange, so a running session would ignore it */
  app.addEventListener('click', e => { const a = e.target.closest ? e.target.closest('a[data-nav]') : null; if (!a) return; const to = (a.getAttribute('href') || '').slice(1); if (to && to === currentRoute()) { e.preventDefault(); App.go(to); } });
}

/* ----- content loading: content.json is one array, one typed record per line ----- */
async function loadContent() {
  const inline = document.getElementById('sccb-content');
  let rows;
  const inlineZh = ZH ? document.getElementById('sccb-content-zh') : null;
  if (inlineZh) rows = JSON.parse(inlineZh.textContent);
  else if (inline) rows = JSON.parse(inline.textContent);
  else {
    /* the Chinese interface reads its own copy of the content; if that file is missing the English one still works */
    let r = ZH ? await fetch('content.zh.json').catch(() => null) : null;
    if (!r || !r.ok) r = await fetch('content.json');
    if (!r.ok) throw new Error('content.json ' + r.status); rows = await r.json();
  }
  if (window.SCCB_MAP_SRC) App.mapSrc = window.SCCB_MAP_SRC;
  const kb = { areas: [], spawns: [], extracts: [], keys: [], threats: [], events: [], routes: [], meta: { facts: [] }, principles: [], mechanics: [], operators: [], loadouts: [],
    carry: { sop: [], comms: [], rules: [], market: [], benchmarks: [] }, glossary: [], range: [], missions: [], stages: [], sources: [] };
  const LISTS = { area: 'areas', spawn: 'spawns', extract: 'extracts', key: 'keys', threat: 'threats', event: 'events', route: 'routes', principle: 'principles', mechanic: 'mechanics', operator: 'operators',
    loadout: 'loadouts', glossary: 'glossary', range: 'range', mission: 'missions', stage: 'stages', source: 'sources' };
  App.cards = []; App.scenarios = []; App.markers = []; App.cats = {};
  for (const r of rows) {
    const t = r._t;
    if (LISTS[t]) kb[LISTS[t]].push(r);
    else if (t === 'card') App.cards.push(r);
    else if (t === 'scenario') App.scenarios.push(r);
    else if (t === 'marker') App.markers.push(r);
    else if (t === 'cats') App.cats = r.cats || {};
    else if (t === 'meta') kb.meta = Object.assign({ facts: [] }, r);
    else if (t === 'carry') kb.carry = Object.assign(kb.carry, r);
  }
  kb.stages.sort((a, b) => a.n - b.n);
  App.kb = kb; App.byId.clear();
  for (const k of ['areas', 'spawns', 'extracts', 'keys', 'threats', 'events', 'routes', 'principles', 'mechanics', 'operators', 'missions', 'range']) for (const o of kb[k]) if (o.id) App.byId.set(o.id, o);
  buildItems();
}

async function boot() {
  try { document.documentElement.lang = ZH ? 'zh-CN' : 'en'; } catch (e) { /* ignore */ }
  App.state = loadLocal(); App.sig = sigOf(App.state);
  buildShell();
  try { await loadContent(); }
  catch (e) { console.error(e); clear(document.getElementById('main')).append(h('div', { class: 'wrap' }, h('div', { class: 'empty' }, T('The training data did not load ({e}). Reload the page.', { e: e && e.message ? e.message : e })))); return; }
  const asof = document.getElementById('asof'); if (asof && App.kb.meta.asOf) asof.textContent = T('Game facts checked {d}', { d: App.kb.meta.asOf });
  window.addEventListener('hashchange', App.render);
  App.render();
  Sync.init();
  document.addEventListener('visibilitychange', () => Sync.wake(document.visibilityState === 'hidden'));
  window.addEventListener('pagehide', () => Sync.wake(true));
  if (typeof initCaps === 'function') initCaps();
  setInterval(updateBadges, 30000);
  window.SCCB = { App, startSession, SRS, Metrics, buildItems, markFact, checkList, t: { cleanState, setMark, saneStamps, mergeMain, importState, saveMain } }; /* handles for the test suites */
}
