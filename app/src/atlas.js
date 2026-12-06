/* ===== Atlas: the map with layers and a detail sheet ===== */
const LAYERS = [['areas', T('Places'), '#e8eef4'], ['spawns', T('Spawns'), '#62cfdc'], ['exits', T('Exits'), '#5fca8a'], ['keys', T('Key doors'), '#b9a3f7'], ['threats', T('Bosses'), '#ff5c5c'],
  ['safes', T('Safes'), '#f3a83c'], ['red', T('Red loot'), '#ff5c5c'], ['loot', T('Other loot'), '#8fa3b6'], ['routes', T('Routes'), '#62cfdc']];
const SAFE_CATS = ['safe', 'small_safe'];
function markerLayer(m) {
  const c = App.cats[m.category] || {};
  if (SAFE_CATS.includes(m.category)) return 'safes';
  if (c.group === 'Red Loot' || m.category === 'rare_spawn') return 'red';
  if (c.group === 'Loot Points' || c.group === 'Event Points') return 'loot';
  return null;
}
function kvRows(pairs) {
  const dl = h('dl', { class: 'kv' });
  for (const [k, v] of pairs) { if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue; dl.append(h('dt', null, k), h('dd', null, v)); }
  return dl;
}
function linkTo(id) {
  const r = ref(id); if (!r) return document.createTextNode(id || '');
  return h('a', { href: '#atlas', onclick: e => { e.preventDefault(); App.ui.atlasSel = id; if (App.current === 'atlas' && App.ui.atlasPick) App.ui.atlasPick(id); else App.go('atlas'); } }, nm(r));
}
const linkList = ids => (ids || []).filter(Boolean).map((id, i) => [i ? (ZH ? '、' : ', ') : '', linkTo(id)]);
function srcLinks(o) {
  const src = (o.src || []).filter(u => /^https:\/\//.test(u)); if (!src.length) return null;
  return h('div', { class: 'small dim' }, TN('Sources: {links}', { links: src.slice(0, 4).map((u, i) => [i ? ' · ' : '', h('a', { href: u, target: '_blank', rel: 'noopener' }, (() => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return T('link'); } })())]) }));
}
function verifyBox(o) {
  if (!o.id) return null;
  const f = factOf(o.id); const needs = unconfirmed(o); const linked = (o.cards || []).length; const drill = !!(o.q || o.cue || linked);
  if (!needs && !f) return null;
  const held = o.q || o.cue ? waits(o) : (o.cards || []).some(waits); /* is something kept out of the drills until this is settled? */
  /* a card can be corrected: the learner's own answer replaces the guide's. A first-check fact passes the correction on to the card that asks it. */
  const fix = o.q || linked ? h('input', { type: 'text', id: 'fix-' + o.id, maxlength: '120', placeholder: linked ? T('If it is different: what does the game show? (optional)') : T('If it is wrong: what is right? (optional)'), value: (f && f.a) || '', 'aria-label': T('What is right instead') }) : null;
  const set = v => {
    const a = v === 'wrong' && fix ? fix.value.trim().slice(0, 120) : ''; markFact(o.id, v, a); App.ui.pbOpen = o.id;
    toast(v === 'ok' ? (held ? T('Confirmed. It is now in your drills.') : T('Marked as confirmed in game')) : a ? T('Corrected. The card now teaches your answer.') : T('Marked as wrong. It is switched off in the drills.')); App.render();
  };
  return h('div', { class: 'fb ' + (f ? (f.v === 'ok' ? 'ok' : 'no') : 'half') },
    h('b', null, f ? (f.v === 'ok' ? T('You confirmed this in game') : f.a ? T('You corrected this') : T('You marked this as wrong')) : o.conf === 'low' || o.verify !== true || !o.conf ? T('Not confirmed for the current version') : T('Not official: check it once in a raid')),
    h('span', { class: 'small' }, f ? (f.a ? T('Your answer: {a}', { a: f.a }) : '') : held ? T('Check it in a raid, then mark it. It stays out of your drills until you do.') : linked ? T('Check it in a raid, then mark it. If the game shows something else, type it below: the card will then teach your answer.') : drill ? T('Check it in a raid, then mark it. ') : T('Check it in a raid, then mark it. Cards built on a fact you mark wrong are switched off.')),
    fix && !(f && f.v === 'ok') ? h('div', { style: { 'max-width': '420px' } }, fix) : null,
    h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => set('ok') }, T('Confirmed in game')), h('button', { class: 'btn sm', type: 'button', onclick: () => set('wrong') }, T('It is wrong')),
      f ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { setMark(App.state.facts, o.id, null); App.ui.pbOpen = o.id; saveMain(); buildItems(); App.render(); } }, T('Clear my mark')) : null));
}
function placeDetail(o) {
  const id = o.id || ''; const kind = id.startsWith('sp-') ? 'spawn' : id.startsWith('ex-') ? 'exit' : id.startsWith('key-') ? 'key' : id.startsWith('th-') ? 'threat' : 'area';
  const head = h('div', { class: 'stack tight' },
    h('div', { class: 'eyebrow' }, { spawn: T('Spawn point'), exit: o.type ? T('Exit · {type}', { type: T(o.type) }) : T('Exit'), key: T('Keycard'), threat: o.kind ? T(o.kind) : T('Threat'), area: [o.zone, o.kind].filter(Boolean).map(v => T(v)).join(' · ') || T('Place') }[kind]),
    h('div', { class: 'h2' }, ZH ? o.zh || o.en : o.en || o.zh, o.conf ? confDots(o.conf) : null),
    ZH ? (o.zh && o.en ? h('div', { class: 'muted', lang: 'en' }, o.en + (slangOf(o) ? ' · ' + slangOf(o) : '')) : slangOf(o) ? h('div', { class: 'muted' }, slangOf(o)) : null)
      : o.zh ? h('div', { class: 'muted', lang: 'zh' }, o.zh + (slangOf(o) ? ' · ' + slangOf(o) : '')) : slangOf(o) ? h('div', { class: 'muted' }, slangOf(o)) : null);
  let body;
  if (kind === 'area') body = [
    h('div', { class: 'row' }, o.value ? h('span', { class: 'pill am' }, T('Loot {v}/5', { v: o.value })) : null, o.heat ? h('span', { class: 'pill ' + (o.heat >= 4 ? 'bad' : o.heat >= 3 ? 'warn' : '') }, T('PvP {v}/5', { v: o.heat })) : null, o.since && o.since !== 'legacy' ? h('span', { class: 'pill cy' }, o.since === '2.0' ? T('New in 2.0') : T('Season 11')) : null),
    o.what ? h('p', null, o.what) : null,
    kvRows([[T('Inside'), o.inside], [T('Loot'), o.loot], [T('Fights'), o.fight], [T('With a client'), o.carry], [T('Connects to'), o.links && o.links.length ? h('span', null, linkList(o.links)) : null]])];
  else if (kind === 'spawn') body = [
    kvRows([[T('Near'), o.near && o.near.length ? h('span', null, linkList(o.near)) : null], [T('To the core'), o.coreTime],
      [T('First contact'), o.contacts && o.contacts.length ? h('ul', { class: 'stack' }, o.contacts.map(c => h('li', { class: 'stack tight' },
        h('b', null, TN('{spawn} squad', { spawn: linkTo(c.spawn) }), c.where ? [' · ', ref(c.where) ? linkTo(c.where) : c.where] : ''), h('span', { class: 'small muted' }, whenNote(c))))) : null],
      [T('Aggressive'), o.openings && o.openings.aggressive], [T('Loot first'), o.openings && o.openings.loot], [T('With a client'), o.openings && o.openings.carry],
      [T('Mistakes'), o.mistakes && o.mistakes.length ? h('ul', { class: 'prose' }, o.mistakes.map(m => h('li', null, m))) : null],
      [T('Exits'), o.exits && o.exits.length ? h('span', null, linkList(o.exits)) : null]])];
  else if (kind === 'exit') body = [o.cond ? h('p', null, o.cond) : null, kvRows([[T('Limits'), o.limits], [T('Classified'), o.classified], [T('Top Secret'), o.topsecret], [T('Use it when'), o.when], [T('Campers'), o.camp]])];
  else if (kind === 'key') body = [kvRows([[T('Door'), [o.area ? linkTo(o.area) : null, o.door ? (o.area ? (ZH ? '。' : '. ') : '') + o.door : '']], [T('Price'), o.price], [T('Uses'), o.uses], [T('Loot'), o.loot], [T('Verdict'), o.verdict ? h('span', { class: 'pill ' + (o.verdict === 'always' ? 'good' : o.verdict === 'skip' ? 'bad' : 'warn') }, T(o.verdict)) : null], [T('Why'), o.why]])];
  else body = [o.what ? h('p', null, o.what) : null, kvRows([[T('Where'), o.area ? linkTo(o.area) : null], [T('Beat or avoid'), o.how], [T('Drops'), o.drops], [T('What it tells you'), o.tells]])];
  return h('div', { class: 'stack' }, head, body, verifyBox(o), srcLinks(o));
}
App.views.atlas = root => {
  const kb = App.kb; const ui = App.ui.atlas || (App.ui.atlas = { on: { areas: true, spawns: true, exits: true, routes: true }, q: '' });
  const host = h('div'); const sheet = h('div', { class: 'panel sheet' });
  const layerBar = h('div', { class: 'layers' });
  const search = h('input', { type: 'search', id: 'atlas-q', placeholder: T('Find a place, spawn, exit or key (English, 中文 or slang)'), value: ui.q, 'aria-label': T('Find on the map') });
  root.append(h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Atlas')), h('h1', { class: 'h1' }, T('Space City map'))),
    h('div', { class: 'row' }, h('div', { class: 'grow', style: { 'min-width': '220px' } }, search)), layerBar,
    h('div', { class: 'grid g-side' }, host, sheet));
  const mv = new MapView(host, { note: T('Base map from the official Delta Force map tool. Tap a label or marker.') });
  const markersByLayer = { safes: [], red: [], loot: [] };
  App.markers.forEach((m, i) => { const L = markerLayer(m); if (L) markersByLayer[L].push({ id: 'mk-' + i, x: m.x, y: m.y, style: L === 'safes' ? 'safe' : L === 'red' ? 'red' : 'loot', title: ZH ? m.name_zh || m.name_en || '' : (m.name_en || '') + (m.name_zh ? ' ' + m.name_zh : '') }); });
  function draw() {
    mv.setAreas(ui.on.areas ? kb.areas : []);
    mv.setMarkers('spawns', ui.on.spawns ? kb.spawns.map(x => ({ id: x.id, x: x.x, y: x.y, style: 'spawn', big: true, label: spawnTag(x) })) : []);
    mv.setMarkers('exits', ui.on.exits ? kb.extracts.map(x => ({ id: x.id, x: x.x, y: x.y, style: x.type || 'regular', big: true, label: nm1(x) })) : []);
    mv.setMarkers('keys', ui.on.keys ? kb.keys.map(x => ({ id: x.id, x: x.x, y: x.y, style: 'key', big: true, label: nm1(x).replace(/\s*[(（].*?[)）]/g, '').trim() })) : []);
    mv.setMarkers('threats', ui.on.threats ? kb.threats.filter(x => typeof x.x === 'number').map(x => ({ id: x.id, x: x.x, y: x.y, style: 'threat', big: true, label: nm1(x) })) : []);
    for (const L of ['safes', 'red', 'loot']) mv.setMarkers(L, ui.on[L] ? markersByLayer[L] : []);
    const sel = App.ui.atlasSel;
    mv.setRoutes(ui.on.routes && sel ? kb.routes.filter(r => r.from === sel || r.to === sel) : []);
    mv.select(sel);
  }
  function drawLayers() {
    clear(layerBar);
    for (const [id, label, c] of LAYERS) {
      const n = id === 'areas' ? kb.areas.length : id === 'spawns' ? kb.spawns.length : id === 'exits' ? kb.extracts.length : id === 'keys' ? kb.keys.length : id === 'threats' ? kb.threats.filter(x => typeof x.x === 'number').length : id === 'routes' ? kb.routes.length : markersByLayer[id].length;
      if (!n) continue;
      layerBar.append(h('button', { class: 'chip', type: 'button', 'data-layer-chip': id, 'aria-pressed': String(!!ui.on[id]), style: { '--c': c }, onclick: () => { ui.on[id] = !ui.on[id]; drawLayers(); draw(); const b = layerBar.querySelector('[data-layer-chip="' + id + '"]'); if (b) b.focus({ preventScroll: true }); } }, h('i'), label + ' ' + n));
    }
  }
  function showSheet() {
    clear(sheet); const id = App.ui.atlasSel; const o = id ? ref(id) : null;
    if (o) {
      sheet.append(placeDetail(o));
      const rts = kb.routes.filter(r => r.from === id || r.to === id);
      if (rts.length) sheet.append(h('hr', { class: 'sep' }), h('div', { class: 'h3' }, T('Routes')), ...rts.map(r => h('details', { class: 'acc' }, h('summary', null, h('span', null, r.name), h('span', { class: 'tag' }, [r.kind && T(r.kind), r.time].filter(Boolean).join(' · '))),
        h('div', null, h('ol', { class: 'prose' }, (r.steps || []).map(x => h('li', null, x))), r.notes ? h('p', { class: 'small muted' }, r.notes) : null))));
      sheet.append(h('div', { class: 'row' }, h('button', { class: 'btn sm ghost', type: 'button', onclick: () => choose(null) }, T('Close'))));
      return;
    }
    if (id && id.startsWith('mk-')) { const m = App.markers[+id.slice(3)]; if (m) { const grp = (App.cats[m.category] || {}).group; sheet.append(h('div', { class: 'eyebrow' }, grp ? T(grp) : T('Marker')), h('div', { class: 'h2' }, ZH ? m.name_zh || m.name_en || m.category : m.name_en || m.category), ZH ? (m.name_zh && m.name_en ? h('div', { class: 'muted', lang: 'en' }, m.name_en) : null) : m.name_zh ? h('div', { class: 'muted', lang: 'zh' }, m.name_zh) : null, m.note ? h('p', null, m.note) : null, h('p', { class: 'small dim' }, T('Container positions come from the official map tool; red-loot and event spots are community reports. Loot is random per raid.'))); return; } }
    const q = ui.q.trim().toLowerCase();
    const groups = [[T('Places'), kb.areas], [T('Spawns'), kb.spawns], [T('Exits'), kb.extracts], [T('Keycards'), kb.keys], [T('Bosses and threats'), kb.threats]];
    const match = o2 => !q || [o2.en, o2.zh, ...(o2.slang || [])].filter(Boolean).join(' ').toLowerCase().includes(q);
    sheet.append(h('div', { class: 'h2' }, q ? T('Matches') : T('Everything on this map')));
    let any = false;
    for (const [label, list] of groups) {
      const l = list.filter(match); if (!l.length) continue; any = true;
      sheet.append(h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, label + ' · ' + l.length), h('div', { class: 'chips' }, l.map(o2 => h('button', { class: 'chip', type: 'button', onclick: () => choose(o2.id) }, nm(o2))))));
    }
    if (!any) sheet.append(h('p', { class: 'muted' }, T('Nothing matches "{q}".', { q: ui.q })));
  }
  function choose(id) {
    App.ui.atlasSel = id; const o = id ? ref(id) : null; const narrow = !!(window.matchMedia && window.matchMedia('(max-width: 1100px)').matches);
    if (o && typeof o.x === 'number') { const key = id.startsWith('sp-') ? 'spawns' : id.startsWith('ex-') ? 'exits' : id.startsWith('key-') ? 'keys' : id.startsWith('th-') ? 'threats' : 'areas'; if (!ui.on[key]) { ui.on[key] = true; drawLayers(); } mv.focus(o.x, o.y, 2.6); }
    draw(); showSheet();
    /* one column (phone): bring the map to the top so the map and the start of the detail are both on screen */
    if (id && narrow) try { host.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { /* ignore */ }
  }
  App.ui.atlasPick = choose;
  mv.onTap(({ id }) => { if (id) choose(id); });
  search.addEventListener('input', () => { ui.q = search.value; if (!App.ui.atlasSel) showSheet(); else { App.ui.atlasSel = null; draw(); showSheet(); } });
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { const q = ui.q.trim().toLowerCase(); if (!q) return; const hit = [...kb.areas, ...kb.spawns, ...kb.extracts, ...kb.keys].find(o => [o.en, o.zh, ...(o.slang || [])].filter(Boolean).join(' ').toLowerCase().includes(q)); if (hit) choose(hit.id); } });
  drawLayers(); draw(); showSheet();
  if (App.ui.atlasSel && ref(App.ui.atlasSel) && typeof ref(App.ui.atlasSel).x === 'number') setTimeout(() => { const o = ref(App.ui.atlasSel); mv.focus(o.x, o.y, 2.6); }, 0);
  return () => { mv.destroy(); App.ui.atlasPick = null; };
};
