/* ===== Playbook: the reference, generated from the content ===== */
const PB_TABS = [['plan', T('Bootcamp plan')], ['spawns', T('Spawns')], ['places', T('Places')], ['exits', T('Exits')], ['keys', T('Keycards')], ['threats', T('Bosses and events')], ['principles', T('Principles')], ['mechanics', T('Mechanics')],
  ['kit', T('Operators and kits')], ['sop', T('Carry SOP')], ['comms', T('Comms')], ['biz', T('Rules and market')], ['words', T('Vocabulary')], ['verify', T('Check in game')], ['sources', T('Sources')]];
const acc = (title, right, kids, open) => h('details', { class: 'acc', open: open || null }, h('summary', null, h('span', null, title), right ? h('span', { class: 'tag' }, right) : null), h('div', null, kids));
const tableOf = (head, rows) => h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, head.map(t => h('th', null, t)))), h('tbody', null, rows.map(r => h('tr', null, r.map(c => h('td', null, c)))))));
const PB = {
  plan(kb) {
    const out = [];
    if ((kb.meta.facts || []).length) out.push(h('div', { class: 'panel' }, h('div', { class: 'h2' }, T('This version of the game')), h('dl', { class: 'kv' }, kb.meta.facts.map(f => [h('dt', null, f.k), h('dd', null, f.v, f.conf ? confDots(f.conf) : null)]))));
    for (const sg of kb.stages) out.push(h('div', { class: 'panel' }, h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Stage {n}', { n: sg.n })), h('div', { class: 'h2' }, sg.name), h('p', { class: 'muted' }, sg.goal)),
      h('div', { class: 'grid g2' },
        h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Pass when')), h('ul', { class: 'prose' }, sg.gates.map(g => h('li', null, g.text + (g.auto && g.target ? T(' (target {t})', { t: g.target }) : ''))))),
        h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('A training day')), h('ul', { class: 'prose' }, (sg.day || []).map(b => h('li', null, h('b', null, T('{block} · {n} min. ', { block: b.block, n: b.minutes })), b.what))))),
      kb.missions.filter(m => m.stage === sg.n).map(m => acc(m.name, T('mission'), [h('p', null, m.objective), kvRows([[T('Rules'), (m.rules || []).join(' ')], [T('Success'), m.success], [T('Watch for'), m.focus], [T('Review'), m.review && m.review.length ? h('ul', { class: 'prose' }, m.review.map(q => h('li', null, q))) : null]])]))));
    return out;
  },
  spawns: kb => kb.spawns.map(o => acc(nm(o), slangOf(o), placeDetail(o))),
  places(kb) {
    const zones = [['core', T('Core')], ['ring', T('Ring around the core')], ['bridge', T('Bridges and passages')], ['dock', T('Docks')], ['outer', T('Outer areas')]];
    const known = zones.map(z => z[0]);
    return [...zones, ['', T('Other')]].map(([z, label]) => { const l = kb.areas.filter(a => (z ? a.zone === z : !known.includes(a.zone))); return l.length ? h('div', { class: 'stack' }, h('div', { class: 'h2' }, label), l.map(o => acc(nm(o), T('loot {v} · pvp {h}', { v: o.value || '?', h: o.heat || '?' }), placeDetail(o)))) : null; });
  },
  exits: kb => kb.extracts.map(o => acc(nm(o), o.type ? T(o.type) : o.type, placeDetail(o))),
  keys: kb => (kb.keys.length ? kb.keys.map(o => acc(nm(o), o.verdict ? T(o.verdict) : o.verdict, placeDetail(o))) : [h('div', { class: 'empty' }, T('No keycards are loaded.'))]),
  threats: kb => [h('div', { class: 'h2' }, T('Bosses and AI')), kb.threats.map(o => acc(nm(o), o.kind ? T(o.kind) : o.kind, placeDetail(o))), h('div', { class: 'h2' }, T('Events and activities')),
    kb.events.map(o => acc(nm(o), '', [h('p', null, o.what, o.conf ? confDots(o.conf) : null), o.steps && o.steps.length ? h('ol', { class: 'prose' }, o.steps.map(x => h('li', null, x))) : null, kvRows([[T('Risk'), o.risk], [T('Worth it'), o.worth]]), verifyBox(o), srcLinks(o)]))],
  principles: kb => [h('p', { class: 'lede' }, T('Game sense is a short list of rules applied fast. Each one has scenarios in Train; the log links your deaths to the rule you broke.')),
    h('div', { class: 'card-list' }, kb.principles.map(p => h('div', { class: 'panel' }, h('div', { class: 'h3' }, p.name), h('p', { class: 'muted small' }, p.why), h('p', null, p.how),
      p.examples && p.examples.length ? h('ul', { class: 'prose small' }, p.examples.map(x => h('li', null, x))) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => startSession({ filter: i => i.type === 'scenario' && i.ref.principle === p.id, title: p.name, back: 'playbook', allStages: true, minutes: 10 }) }, T('Drill scenarios'))))))],
  mechanics(kb) {
    const topics = uniq(kb.mechanics.map(m => m.topic));
    return topics.map(t => h('div', { class: 'stack' }, h('div', { class: 'h2' }, T(t)), kb.mechanics.filter(m => m.topic === t).map(m => acc([m.title, m.conf ? confDots(m.conf) : null], '', [
      (m.body || []).map(p => h('p', { style: { 'max-width': '72ch' } }, p)), m.table && m.table.head ? tableOf(m.table.head, m.table.rows || []) : null, verifyBox(m), srcLinks(m)]))));
  },
  kit: kb => [h('div', { class: 'h2' }, T('Operators')),
    kb.operators.length ? tableOf([T('Operator'), T('Class'), T('Kit'), T('Role in a carry squad'), T('Fit')], kb.operators.map(o => [h('span', null, nmNode(o), o.conf ? confDots(o.conf) : null), o.class ? T(o.class) : '', h('ul', { class: 'stack tight small' }, (o.kit || []).map(x => h('li', null, x))), [o.role, o.why].filter(Boolean).join(' '), h('span', { class: 'mono' }, (o.carryFit || '?') + '/5')])) : h('div', { class: 'empty' }, T('No operators are loaded.')),
    h('div', { class: 'h2' }, T('Kits')), h('div', { class: 'card-list' }, kb.loadouts.map(l => h('div', { class: 'panel' }, h('div', { class: 'h3' }, l.name), kvRows([[T('Budget'), l.budget], [T('Weapon'), l.weapon], [T('Ammo'), l.ammo], [T('Armour'), l.armor], [T('Notes'), l.notes]]))))],
  sop: kb => [h('p', { class: 'lede' }, T('The standard operating procedure for a run with a paying client. Read it once, then use it as a checklist until it is habit.')),
    h('div', { class: 'card-list' }, (kb.carry.sop || []).map(ph => h('div', { class: 'panel' }, h('div', { class: 'eyebrow' }, ph.phase), h('ul', { class: 'prose' }, (ph.items || []).map(x => h('li', null, x)))))),
    (kb.carry.benchmarks || []).length ? h('div', { class: 'panel' }, h('div', { class: 'h2' }, T('Carry-ready benchmarks')), tableOf([T('Benchmark'), T('Target'), T('How to measure')], kb.carry.benchmarks.map(b => [b.name, b.target, b.how]))) : null],
  comms: kb => [h('p', { class: 'lede' }, T('Short, fixed phrases. Say who, where, what. Chinese lines are what players say on the Chinese server.')),
    tableOf([T('Situation'), T('English'), '中文'], (kb.carry.comms || []).map(c => [c.situation, c.en, h('span', { lang: 'zh' }, c.zh || '')]))],
  biz: kb => [h('div', { class: 'h2' }, T('Rules and account risk')), (kb.carry.rules || []).map(r => h('div', { class: 'panel' }, h('div', { class: 'row between' }, h('div', { class: 'h3' }, r.title), h('span', { class: 'pill ' + (r.risk === 'high' ? 'bad' : r.risk === 'medium' ? 'warn' : 'good') }, T((r.risk || 'low') + ' risk'))), h('p', { style: { 'max-width': '72ch' } }, r.body), srcLinks(r))),
    h('div', { class: 'h2' }, T('The market')), (kb.carry.market || []).map(r => h('div', { class: 'panel' }, h('div', { class: 'h3' }, r.title), h('p', { style: { 'max-width': '72ch' } }, r.body), srcLinks(r)))],
  words: kb => [tableOf([T('English'), '中文', T('Meaning')], kb.glossary.map(g => [g.en, h('span', { lang: 'zh' }, g.zh || ''), g.def]))],
  verify(kb) {
    const all = checkList();
    const first = (kb.meta.checkFirst || []).map(id => all.find(o => o.id === id)).filter(Boolean); const rest = all.filter(o => !first.includes(o));
    const done = all.filter(o => factOf(o.id)).length; const waiting = [...App.cards, ...App.scenarios].filter(waits).length;
    const mark = o => { const f = factOf(o.id); return f ? h('span', { class: 'pill ' + (f.v === 'ok' ? 'good' : 'bad') }, T(f.v === 'ok' ? 'confirmed' : f.a ? 'corrected' : 'wrong')) : null; };
    const row = o => acc([o.q || o.title || nm(o), mark(o)], o.q ? T('card') : o.cue ? T('scenario') : o.conf ? T(o.conf) : '',
      o.q ? [h('p', null, T('Guides say: {a}', { a: o.a })), o.why ? h('p', { class: 'muted' }, o.why) : null, verifyBox(o)]
        : o.cue ? [h('p', null, o.cue), o.takeaway ? h('p', { class: 'muted' }, T('Rule it teaches: {t}', { t: o.takeaway })) : null, verifyBox(o)]
        : o.title ? [(o.body || []).map(p => h('p', null, p)), (o.cards || []).map(c => h('p', { class: 'muted' }, T(waits(c) ? 'Card that waits for this: {q} Answer taught: {a}' : 'Card that asks this: {q} Answer taught: {a}', { q: c.q, a: (App.items.get('cd:' + c.id) || { ref: c }).ref.a }))), verifyBox(o)] : o.steps ? [h('p', null, o.what), verifyBox(o)] : placeDetail(o), App.ui.pbOpen === o.id);
    return [h('p', { class: 'lede' }, T('These facts come from a single or older source, or the sources disagreed. Settle each one in a raid and mark it. {done} of {total} settled.', { done, total: all.length })),
      waiting ? h('p', { class: 'muted' }, T('{n} cards and scenarios built on them are kept out of your drills until you confirm or correct them, so you never memorise a number nobody has checked. To drill them anyway, switch on "Drill unconfirmed facts too" in Train.', { n: waiting })) : null,
      first.length ? h('div', { class: 'h2' }, T('Check these first')) : null, first.map(row),
      rest.length && first.length ? h('div', { class: 'h2' }, T('Everything else')) : null,
      all.length ? rest.map(row) : h('div', { class: 'empty' }, T('Nothing is waiting for a check.'))];
  },
  sources: kb => [h('p', { class: 'lede' }, T('Where the facts come from. Game facts were checked on {date}; patches change them, so trust the game over this page.', { date: kb.meta.asOf || '?' })),
    h('ul', { class: 'stack' }, kb.sources.map(x => h('li', null, /^https:\/\//.test(x.url) ? h('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.title || x.url) : x.title || x.url, x.date ? h('span', { class: 'tag' }, ' ' + x.date) : null, x.note ? h('div', { class: 'small muted' }, x.note) : null)))],
};
App.views.playbook = root => {
  const kb = App.kb; const tab = PB[App.ui.pbTab] ? App.ui.pbTab : 'plan';
  const body = h('div', { class: 'stack' });
  const q = h('input', { type: 'search', id: 'pb-q', placeholder: T('Filter this page'), value: App.ui.pbQ || '', 'aria-label': T('Filter this page') });
  const apply = () => { const t = (q.value || '').trim().toLowerCase(); App.ui.pbQ = q.value; body.querySelectorAll('details.acc, .card-list > .panel, .stack > .panel, tbody > tr').forEach(el => { el.hidden = !!t && !el.textContent.toLowerCase().includes(t); }); };
  q.addEventListener('input', apply);
  root.append(h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Reference')), h('h1', { class: 'h1' }, T('Playbook'))),
    h('div', { class: 'tabsbar many', role: 'tablist' }, PB_TABS.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), onclick: () => { App.ui.pbTab = id; App.ui.pbQ = ''; App.render(); } }, label))),
    h('label', { class: 'f tabsel' }, T('Section'), h('select', { id: 'pb-tab', onchange: e => { App.ui.pbTab = e.target.value; App.ui.pbQ = ''; App.render(); } }, PB_TABS.map(([id, label]) => h('option', { value: id, selected: tab === id || null }, label)))),
    h('div', { style: { 'max-width': '360px' } }, q), body);
  addKids(body, [PB[tab](kb)]);
  apply();
};
