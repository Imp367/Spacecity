/* ===== Raid companion: mission, spawn card, raid clock, one-minute log ===== */
const SQUADS = [['solo', T('Solo')], ['duo', T('Duo')], ['trio', T('Trio')], ['mock', T('Mock carry')], ['client', T('Paid client')]];
const SQUAD_NAME = Object.fromEntries(SQUADS);
function nextMission(skip) {
  const st = App.state, ms = App.kb.missions; if (!ms.length) return null;
  const same = ms.filter(m => m.stage === st.plan.stage); const pool = (same.length ? same : ms.filter(m => m.stage <= st.plan.stage)).filter(m => m.id !== skip);
  return (pool.length ? pool : ms).slice().sort((a, b) => doneCount(a.id) - doneCount(b.id))[0] || null;
}
function currentMission() {
  const st = App.state; let m = App.kb.missions.find(x => x.id === st.plan.mission);
  if (!m || m.stage > st.plan.stage) m = nextMission();
  return m || null;
}
function blankRaid() { return { spawn: App.ui.raidSpawn || null, squad: 'solo', result: null, exit: null, cause: null, killer: null, at: null, minute: '', haul: '', cost: '', kills: '', missionOk: false, clientOk: false, targetOk: false, note: '' }; }
const Clock = { t0: 0, timer: null };

App.views.raid = root => {
  const st = App.state, kb = App.kb; const tab = App.ui.raidTab || 'brief';
  const tabBtn = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), onclick: () => { if (id === 'brief' && App.ui.editRaid) { App.ui.editRaid = null; App.ui.raidForm = null; } App.ui.raidTab = id; App.render(); } }, label);
  root.append(h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Raid companion')), h('h1', { class: 'h1' }, tab === 'log' ? T('Log the raid') : T('Brief'))),
    h('div', { class: 'tabsbar', role: 'tablist' }, tabBtn('brief', T('Before and during')), tabBtn('log', T('After: one-minute log'))));
  let mv = null;
  if (tab === 'brief') mv = raidBrief(root); else mv = raidLog(root);
  return () => { if (mv) mv.destroy(); };
};

/* one enemy squad you can meet early: who and where in bold, when and what to do under it */
function contactLine(c) {
  const who = ref(c.spawn), where = ref(c.where);
  return h('li', { class: 'stack tight' },
    h('b', null, who || c.spawn ? T('{who} squad', { who: who ? nm1(who) : c.spawn }) : T('A squad squad'), c.where ? ' · ' + (where ? nm1(where) : c.where) : ''),
    h('span', { class: 'small muted' }, whenNote(c)));
}
function raidBrief(root) {
  const st = App.state, kb = App.kb; const m = currentMission(); const sp = ref(App.ui.raidSpawn);
  const spawnPanel = h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, T('Where did you spawn?')), h('span', { class: 'small dim' }, T('Tap it as the raid loads'))),
    h('div', { class: 'spawn-grid' }, kb.spawns.map(x => h('button', { type: 'button', 'aria-pressed': String(App.ui.raidSpawn === x.id), onclick: () => { App.ui.raidSpawn = x.id; App.ui.raidJump = true; App.render(); } },
      h('b', null, (x.slang && x.slang[0]) || x.zh || x.en), h('span', null, ZH ? (x.zh && x.zh !== (x.slang && x.slang[0]) ? x.zh : '') : x.en)))));
  const missionPanel = m ? h('div', { class: 'panel' + (sp ? '' : ' hot') },
    h('div', { class: 'head' }, h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Mission · stage {n}', { n: m.stage })), h('div', { class: 'h2' }, m.name)), h('span', { class: 'pill' }, T('flown {n}×', { n: doneCount(m.id) }))),
    h('p', null, m.objective),
    kvRows([[T('Rules'), m.rules && m.rules.length ? h('ul', { class: 'prose' }, m.rules.map(x => h('li', null, x))) : null], [T('Success'), m.success], [T('Watch for'), m.focus],
      [T('Review after the raid'), sp && m.review && m.review.length ? h('ul', { class: 'prose' }, m.review.map(x => h('li', null, x))) : null]]),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: () => { const n = nextMission(m.id); if (n) { st.plan.mission = n.id; saveMain(); App.render(); } } }, T('Another mission')),
      h('button', { class: 'btn', type: 'button', onclick: () => { App.ui.raidTab = 'log'; App.render(); } }, T('Raid over: log it'))))
    : h('div', { class: 'empty' }, T('No missions are loaded.'));
  root.append(spawnPanel);
  if (!sp) root.append(missionPanel);
  let mv = null;
  if (sp) {
    const mode = App.ui.openMode || 'carry'; const op = sp.openings || {};
    const modeBtn = (id, label) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(mode === id), onclick: () => { App.ui.openMode = id; App.render(); } }, label);
    const host = h('div');
    /* what to do in THIS raid from THIS spawn comes first; the general openings for the spawn follow */
    const fromHere = m ? h('div', { class: 'panel hot' },
      h('div', { class: 'eyebrow' }, T('This raid · mission from {spawn}', { spawn: (sp.slang && sp.slang[0]) || sp.en })),
      h('div', { class: 'h2' }, m.name),
      h('p', null, (m.bySpawn && m.bySpawn[sp.id]) || m.objective),
      m.success ? h('p', { class: 'small muted' }, T('Success: {s}', { s: m.success })) : null) : null;
    const opening = h('div', { class: 'panel' },
        h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Opening')), h('div', { class: 'h2' }, nmNode(sp), confDots(sp.conf))),
        h('div', { class: 'chips' }, modeBtn('carry', T('With a client')), modeBtn('aggressive', T('Aggressive')), modeBtn('loot', T('Loot first'))),
        h('p', null, op[mode] || T('No opening written for this mode yet.')),
        kvRows([
          [T('First contact'), sp.contacts && sp.contacts.length ? h('ul', { class: 'stack' }, sp.contacts.map(contactLine)) : null],
          [T('To the core'), sp.coreTime], [T('Near'), (sp.near || []).map(refName).join(', ')],
          [T('Do not'), sp.mistakes && sp.mistakes.length ? h('ul', { class: 'prose' }, sp.mistakes.map(x => h('li', null, x))) : null],
          [T('Exits'), (sp.exits || []).map(refName).join(', ')]]),
        verifyBox(sp));
    const side = h('div', { class: 'stack', id: 'raid-opening' }, fromHere, opening);
    root.append(h('div', { class: 'grid g-side flip' }, h('div', { class: 'stack' }, host), side), missionPanel);
    /* the tap on a spawn brings the mission and the opening to the top of the screen */
    if (App.ui.raidJump) { App.ui.raidJump = false; requestAnimationFrame(() => { try { side.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { /* ignore */ } }); }
    mv = new MapView(host, { small: true });
    mv.setAreas(kb.areas);
    mv.setMarkers('spawns', kb.spawns.map(x => ({ id: x.id, x: x.x, y: x.y, style: 'spawn', big: x === sp, label: x === sp ? T('YOU') : spawnTag(x) })));
    mv.setMarkers('exits', kb.extracts.filter(x => !sp.exits || !sp.exits.length || sp.exits.includes(x.id)).map(x => ({ id: x.id, x: x.x, y: x.y, style: x.type || 'regular', big: true, label: nm1(x) })));
    mv.setRoutes(kb.routes.filter(r => r.from === sp.id));
    /* frame the spawn together with the core it runs to, not the empty ground around the spawn */
    setTimeout(() => { const cx = (HOME_VIEW[0] + HOME_VIEW[2]) / 2, cy = (HOME_VIEW[1] + HOME_VIEW[3]) / 2, pad = 0.07; mv.fit([Math.min(sp.x, cx) - pad, Math.min(sp.y, cy) - pad, Math.max(sp.x, cx) + pad, Math.max(sp.y, cy) + pad]); }, 0);

    /* raid clock and personal timings */
    const key = p => sp.id + '>' + p; const mine = Object.entries(st.timings).filter(([k]) => k.startsWith(sp.id + '>'));
    const out = h('span', { class: 'clock mono h2' }, Clock.t0 ? fmtClock(Date.now() - Clock.t0) : '00:00');
    clearInterval(Clock.timer); if (Clock.t0) Clock.timer = setInterval(() => { if (!document.body.contains(out)) return clearInterval(Clock.timer); out.textContent = fmtClock(Date.now() - Clock.t0); }, 500);
    const sel = h('select', { id: 'clock-place', 'aria-label': T('Place reached') }, [...kb.areas, ...kb.extracts].map(p => h('option', { value: p.id }, nm(p))));
    root.append(h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, T('Raid clock')), h('span', { class: 'small dim' }, T('Your own run times beat any guide'))),
      h('div', { class: 'row' }, out,
        h('button', { class: 'btn', type: 'button', onclick: () => { Clock.t0 = Clock.t0 ? 0 : Date.now(); App.render(); } }, Clock.t0 ? T('Stop and reset') : T('Start at spawn')),
        h('div', { style: { width: '230px', 'max-width': '100%' } }, sel),
        h('button', { class: 'btn', type: 'button', disabled: Clock.t0 ? null : true, onclick: () => { const secs = Math.round((Date.now() - Clock.t0) / 1000); (st.timings[key(sel.value)] = st.timings[key(sel.value)] || []).push({ t: Date.now(), v: secs }); saveMain(); toast(T('Saved {time} to {place}', { time: fmtClock(secs * 1000), place: refName(sel.value) })); App.render(); } }, T('I am here now'))),
      mine.length ? h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, T('From {place} to', { place: nm(sp) })), h('th', { class: 'n' }, T('Best')), h('th', { class: 'n' }, T('Median')), h('th', { class: 'n' }, T('Runs')))),
        h('tbody', null, mine.map(([k, list]) => { const v = tvals(list); return v.length ? h('tr', null, h('td', null, refName(k.split('>')[1])), h('td', { class: 'n' }, fmtClock(Math.min(...v) * 1000)), h('td', { class: 'n' }, fmtClock(median(v) * 1000)), h('td', { class: 'n' }, v.length)) : null; })))) : null));
  }
  return mv;
}

function raidLog(root) {
  const st = App.state, kb = App.kb;
  const editing = App.ui.editRaid ? st.raids.find(r => r.id === App.ui.editRaid) : null;
  const f = App.ui.raidForm || (App.ui.raidForm = editing ? Object.assign(blankRaid(), clone(editing)) : blankRaid());
  if (App.ui.justSaved) { const r = st.raids.find(x => x.id === App.ui.justSaved); App.ui.justSaved = null; if (r) { root.append(savedPanel(r)); } }
  const set = (k, v) => { f[k] = f[k] === v && k !== 'result' ? null : v; App.render(); };
  const chips = (k, list) => h('div', { class: 'chips' }, list.map(([v, label]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(f[k] === v), onclick: () => set(k, v) }, label)));
  const num = (k, label, ph) => h('label', { class: 'f' }, label, h('input', { type: 'number', id: 'rf-' + k, inputmode: 'decimal', step: 'any', placeholder: ph || '', value: f[k], oninput: e => { f[k] = e.target.value; } }));
  const box = (k, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'rf-' + k, checked: f[k] || null, onchange: e => { f[k] = e.target.checked; } }), h('span', null, label));
  const m = editing ? (editing.mission ? ref(editing.mission) : null) : currentMission(); /* an old raid keeps the mission it was flown on */
  const form = h('div', { class: 'panel' },
    h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Spawn')), chips('spawn', kb.spawns.map(x => [x.id, (x.slang && x.slang[0]) || x.en]))),
    h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Squad')), chips('squad', SQUADS)),
    h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Result')), chips('result', [['out', T('Extracted')], ['dead', T('Died')], ['mia', T('Ran out of time')]])));
  let mv = null;
  if (f.result === 'out') form.append(h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Exit used')), chips('exit', kb.extracts.map(x => [x.id, nm1(x)]))));
  if (f.result === 'dead') {
    const host = h('div');
    form.append(h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('What killed you? Pick the first mistake, not the last bullet')), chips('cause', CAUSES.map(c => [c[0], T(c[1])]))),
      h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Killed by')), chips('killer', [['squad', T('Player squad')], ['solo', T('Solo player')], ['ai', T('AI soldiers')], ['boss', T('Boss')]])),
      h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Where did you die? Tap the map')), host));
    mv = new MapView(host, { small: true, pick: true });
    mv.setAreas(kb.areas);
    if (f.at) mv.mark(f.at[0], f.at[1], 'you');
    mv.onTap(({ x, y }) => { f.at = [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]; mv.clearMarks(); mv.mark(x, y, 'you'); });
  }
  if (f.squad === 'mock' || f.squad === 'client') form.append(h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Client')), box('clientOk', T('The client extracted alive')), box('targetOk', T('The promised value was reached'))));
  form.append(
    h('div', { class: 'grid g4' }, num('minute', T('Raid minute it ended'), T('e.g. {n}', { n: 14 })), num('haul', T('Value extracted'), T('e.g. {n}', { n: 1200000 })), num('cost', T('Kit value brought in'), T('e.g. {n}', { n: 450000 })), num('kills', T('Player kills'), '0')),
    m ? box('missionOk', T('Mission accomplished: {name}', { name: m.name })) : null,
    h('label', { class: 'f' }, T('One-line lesson. What will you do differently next raid?'), h('input', { type: 'text', id: 'rf-note', maxlength: '240', value: f.note, oninput: e => { f.note = e.target.value; } })),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary big', type: 'button', onclick: () => saveRaidForm(f, editing, m) }, editing ? T('Save changes') : T('Save raid')),
      editing ? h('button', { class: 'btn', type: 'button', onclick: () => { App.ui.editRaid = null; App.ui.raidForm = null; App.go('stats'); } }, T('Cancel')) : h('button', { class: 'btn ghost', type: 'button', onclick: () => { App.ui.raidForm = null; App.render(); } }, T('Clear'))));
  root.append(form);
  return mv;
}
function saveRaidForm(f, editing, m) {
  const st = App.state;
  if (!f.result) return toast(T('Pick the result first'));
  if (!f.spawn && App.kb.spawns.length) return toast(T('Pick the spawn first'));
  if (f.result === 'dead' && !f.cause) return toast(T('Pick what killed you. That choice drives your drills.'));
  const n = v => { const x = parseFloat(v); return isNaN(x) ? null : x; };
  const r = editing || { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now() };
  Object.assign(r, { spawn: f.spawn, squad: f.squad || 'solo', result: f.result, exit: f.result === 'out' ? f.exit : null, cause: f.result === 'dead' ? f.cause : null, killer: f.result === 'dead' ? f.killer : null,
    at: f.result === 'dead' ? f.at : null, minute: n(f.minute), haul: n(f.haul), cost: n(f.cost), kills: n(f.kills), mission: editing ? editing.mission || null : m ? m.id : null, missionOk: !!f.missionOk,
    clientOk: !!f.clientOk, targetOk: !!f.targetOk, note: (f.note || '').slice(0, 240) });
  if (!editing) { st.raids.push(r); if (m && f.missionOk) { doneAdd(m.id); const nx = nextMission(m.id); if (nx) st.plan.mission = nx.id; saveMain(); } }
  saveRaid(r);
  App.ui.raidForm = null; App.ui.editRaid = null; App.ui.justSaved = r.id; App.ui.justEdited = !!editing; App.ui.raidTab = 'log';
  toast(editing ? T('Raid updated') : T('Raid saved')); App.go('raid');
}
function savedPanel(r) {
  const cc = CAUSES.find(c => c[0] === r.cause);
  const pr = cc ? App.kb.principles.filter(p => (p.causes || []).includes(cc[0])) : [];
  const n = Metrics.raids().indexOf(r) + 1; const edited = App.ui.justEdited; App.ui.justEdited = false;
  return h('div', { class: 'panel hot' },
    h('div', { class: 'eyebrow' }, n ? T(edited ? 'Updated · raid {n}' : 'Saved · raid {n}', { n }) : T(edited ? 'Updated' : 'Saved')),
    h('div', { class: 'h2' }, r.result === 'out' ? (r.haul ? T('Extracted with {v}', { v: fmtK(r.haul) }) : T('Extracted')) : r.result === 'dead' ? T('Died: {cause}', { cause: cc ? T(cc[1]) : T('cause not set') }) : T('Out of time')),
    cc ? h('p', null, T(cc[2])) : r.result === 'out' ? h('p', { class: 'muted' }, T('Good. Ask what nearly went wrong and write it in the lesson line next time.')) : null,
    h('div', { class: 'row' },
      pr.map(p => h('button', { class: 'btn', type: 'button', onclick: () => startSession({ filter: i => i.type === 'scenario' && i.ref.principle === p.id, title: p.name, back: 'raid', allStages: true, minutes: 5 }) }, T('Drill: {name}', { name: p.name }))),
      App.caps.ask ? h('button', { class: 'btn', type: 'button', onclick: () => { App.ui.coachRaid = r.id; App.go('coach'); } }, T('Ask the coach about this raid')) : null,
      h('button', { class: 'btn ghost', type: 'button', onclick: () => App.go('stats') }, T('Open the log'))));
}
