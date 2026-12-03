/* ===== Today: stage, gates, day plan, next action ===== */
const CAUSES = [
  ['aim', 'Lost a fair duel', 'Mechanics: warm up on the range and take fewer 50/50 duels. Fight from an angle you prepared.'],
  ['surprise', 'Never knew they were there', 'Information: stop and listen before each crossing; read doors, bodies and missing AI.'],
  ['third', 'Third-partied during or after a fight', 'Tempo: finish or leave within the noise window, then relocate before healing and looting.'],
  ['loot', 'Killed while looting or in the bag', 'Security: one loots, one watches; loot in bursts and close the bag at every sound.'],
  ['open', 'Caught in the open or in a bad spot', 'Positioning: move cover to cover; cross open ground with smoke or not at all.'],
  ['push', 'Pushed without information or utility', 'Entry: no push without a known position and a grenade or flash first.'],
  ['late', 'Walked into a squad that was already set up', 'Timing: know who reaches each choke first from every spawn and arrive early or go around.'],
  ['exit', 'Ambushed at the exit', 'Exit protocol: scout the exit from range, clear the usual camp spots, extract as the last move.'],
  ['pve', 'AI or boss damage', 'PvE respect: kill or avoid the dangerous AI types first; never fight players with AI on your back.'],
  ['gear', 'Wrong ammo or armour for the lobby', 'Loadout: bring ammo that beats the usual armour here; repair before the next fight.'],
  ['team', 'Split from the team or miscommunication', 'Teamwork: call every move before making it; stay within one sprint of each other.'],
  ['greed', 'Stayed too long', 'Risk: set a leave-by time and a value target at spawn and obey the first one reached.'],
];
const CAUSE_NAME = Object.fromEntries(CAUSES.map(c => [c[0], c[1]]));
function deathCauses(n) {
  const m = new Map();
  for (const r of Metrics.raids().slice(-(n || 9999))) if (r.result === 'dead' && r.cause) m.set(r.cause, (m.get(r.cause) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
/* gates measured as a share show it: "0% / 90%" of ten exit cards, not "0 / 90" */
const PCT_GATES = new Set(['map_mastery', 'exit_mastery', 'card_mastery', 'stage_mastery', 'scenario_acc', 'extract_rate20']);
const gateUnit = g => (PCT_GATES.has(g.auto) ? '%' : '');
function weakItems(n) {
  /* missed twice or more and not mastered since: a card that was hard once and is known now does not belong on this list */
  return [...App.items.values()].map(i => [i, App.state.srs[i.id]]).filter(([i, r]) => r && r.l >= 2 && !SRS.mastered(i.id)).sort((a, b) => b[1].l / b[1].n - a[1].l / a[1].n).slice(0, n).map(x => x[0]);
}
function goBlock(b) {
  const m = b.minutes || 10;
  if (b.go === 'session') startSession({ minutes: m, title: b.block, back: 'today' });
  else if (b.go === 'scenarios') startSession({ types: ['scenario'], minutes: m, title: b.block, back: 'today', allStages: false });
  else if (b.go === 'range') App.go('train');
  else if (b.go === 'raid') App.go('raid');
  else if (b.go === 'review') App.go('stats');
  else if (b.go === 'atlas') App.go('atlas');
  else App.go('train');
}
App.views.today = root => {
  const st = App.state, kb = App.kb;
  const stage = kb.stages.find(x => x.n === st.plan.stage) || kb.stages[0];
  const all = countSession({}); const day = dayKey(); const dd = st.plan.days[day] || { blocks: {}, min: 0, ans: 0 };
  const firstRun = !Object.keys(st.srs).length && !st.raids.length;
  root.append(h('div', { class: 'stack tight' },
    h('div', { class: 'eyebrow' }, stage ? 'Stage ' + stage.n + ' of ' + kb.stages.length : 'Space City'),
    h('h1', { class: 'h1' }, stage ? stage.name : 'Today'),
    stage ? h('p', { class: 'lede' }, stage.goal) : null));
  /* a tap on another stage only shows it; the learner's stage changes with the button, never by a stray tap */
  const peek = App.ui.stagePeek && App.ui.stagePeek !== st.plan.stage ? kb.stages.find(x => x.n === App.ui.stagePeek) : null;
  if (kb.stages.length) root.append(h('div', { class: 'ladder', role: 'list' }, kb.stages.map(sg => h('button', { type: 'button', role: 'listitem', class: (sg.n < st.plan.stage ? 'done' : '') + (peek && peek.n === sg.n ? ' peek' : ''), 'aria-current': sg.n === st.plan.stage ? 'step' : null,
    onclick: () => { App.ui.stagePeek = sg.n === st.plan.stage || (peek && peek.n === sg.n) ? null : sg.n; App.render(); } }, h('span', { class: 'n' }, 'STAGE ' + sg.n), h('b', null, sg.name)))));
  if (peek) root.append(h('div', { class: 'panel' },
    h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, 'Stage ' + peek.n + (peek.n > st.plan.stage ? ' · later' : ' · done before')), h('div', { class: 'h2' }, peek.name), h('p', { class: 'muted' }, peek.goal)),
    h('ul', { class: 'prose small' }, peek.gates.map(g => h('li', null, g.text + (g.auto && g.target ? ' (target ' + g.target + gateUnit(g) + ')' : '')))),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: () => { st.plan.stage = peek.n; App.ui.stagePeek = null; saveMain(); toast('Now working on stage ' + peek.n); App.render(); } }, 'Work on stage ' + peek.n + ' now'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { App.ui.stagePeek = null; App.render(); } }, 'Close'))));

  const mission = currentMission();
  root.append(h('div', { class: 'grid g2' },
    h('div', { class: 'panel hot' },
      h('div', { class: 'eyebrow' }, 'Recall'),
      h('div', { class: 'h2' }, all.due ? all.due + ' cards due now' : all.fresh ? all.fresh + ' new cards ready' : 'Recall is clear'),
      h('p', { class: 'muted small' }, 'Timed cards on the map, exits, rules and decisions. Wrong or slow answers return within minutes.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary big', type: 'button', onclick: () => startSession({ title: 'Mixed session', back: 'today' }) }, 'Start ' + st.settings.sessionLen + ' min'),
        h('button', { class: 'btn', type: 'button', onclick: () => startSession({ minutes: 2, title: 'Queue drill', back: 'today' }) }, '2-min queue drill'))),
    h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'Next raid'),
      h('div', { class: 'h2' }, mission ? mission.name : 'Free raid'),
      h('p', { class: 'muted small' }, mission ? mission.objective : 'Pick a mission in the raid companion so every raid trains one thing.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary big', type: 'button', onclick: () => App.go('raid') }, 'Raid companion'),
        h('button', { class: 'btn', type: 'button', onclick: () => { App.ui.raidTab = 'log'; App.go('raid'); } }, 'Log a raid')))));

  if (firstRun) root.append(h('div', { class: 'panel' }, h('div', { class: 'h2' }, 'How the bootcamp works'),
    h('ol', { class: 'prose' },
      h('li', null, 'Recall first. Short timed sessions put the map, exits and rules in your head before you pay for mistakes in a raid.'),
      h('li', null, 'Every raid has one mission. A raid with a single goal teaches more than three raids played for loot.'),
      h('li', null, 'Log each raid in under a minute. The log finds the mistake you repeat and prescribes the drill that fixes it.'),
      h('li', null, 'Stages are passed on numbers, not on days. Train as many hours as you like; the gates say when to move on.'))));

  /* gates */
  if (stage) {
    const gs = stage.gates.map(g => [g, Metrics.gate(g)]); const okAll = gs.length && gs.every(x => x[1].ok); const next = kb.stages.find(x => x.n === stage.n + 1);
    root.append(h('div', { class: 'grid g-side' },
      h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, 'Gates for stage ' + stage.n), h('span', { class: 'pill ' + (okAll ? 'good' : '') }, gs.filter(x => x[1].ok).length + ' / ' + gs.length + ' passed')),
        h('div', { class: 'stack' }, gs.map(([g, r]) => r.auto
          ? h('div', { class: 'stack tight' }, h('div', { class: 'row between' }, h('span', null, g.text), h('span', { class: 'mono small ' + (r.ok ? '' : 'muted') }, (r.v == null ? 0 : r.v) + gateUnit(g) + ' / ' + g.target + gateUnit(g))),
              h('div', { class: 'bar ' + (r.ok ? 'good' : '') }, h('i', { style: { '--v': clamp(pct(r.v || 0, g.target || 1), 0, 100) + '%' } })))
          : h('label', { class: 'check' + (r.ok ? ' done' : '') }, h('input', { type: 'checkbox', id: 'gate-' + g.id, checked: r.ok || null, onchange: e => { setMark(st.plan.gates, g.id, e.target.checked); saveMain(); App.render(); } }), h('span', null, g.text)))),
        next ? h('div', { class: 'row' }, h('button', { class: 'btn ' + (okAll ? 'primary' : ''), type: 'button', onclick: () => { st.plan.stage = next.n; saveMain(); App.render(); } }, okAll ? 'Advance to stage ' + next.n : 'Move on to stage ' + next.n + ' anyway')) : null),
      h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, 'Today'), h('span', { class: 'mono small muted' }, (dd.min || 0) + ' min · ' + (dd.ans || 0) + ' answers')),
        h('div', { class: 'stack tight' }, (stage.day || []).map((b, i) => h('div', { class: 'row', style: { 'flex-wrap': 'nowrap', 'align-items': 'flex-start' } },
          h('label', { class: 'check grow' + (dd.blocks && on(dd.blocks[i]) ? ' done' : '') },
            h('input', { type: 'checkbox', id: 'blk-' + i, checked: (dd.blocks && on(dd.blocks[i])) || null, onchange: e => { const now = dayKey(); const d = st.plan.days[now] = normDay(st.plan.days[now]); setMark(d.blocks, i, e.target.checked); saveMain(); App.render(); } }),
            h('span', null, h('b', null, b.block), ' ', h('span', { class: 'tag' }, (b.minutes || 0) + ' min'), h('br'), h('span', { class: 'small muted' }, b.what))),
          h('button', { class: 'btn sm', type: 'button', onclick: () => goBlock(b) }, 'Go')))))));
  }

  /* scouting list: facts nobody has confirmed for this version */
  const loose = checkList().filter(o => !factOf(o.id));
  if (loose.length) root.append(h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, 'Scouting list'), h('span', { class: 'pill warn' }, loose.length + ' unconfirmed')),
    h('p', { class: 'muted small', style: { 'max-width': '78ch' } }, 'Facts that no current source confirms, such as the raid length, exit timings, slot counts and keycard uses. Settle three per scouting raid. Cards and scenarios built on them stay out of your drills until you confirm or correct them.'),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => { App.ui.pbTab = 'verify'; App.go('playbook'); } }, 'Open the list'))));

  /* readiness */
  const sa = Metrics.scenarioAcc(), er = Metrics.extractRate(20);
  root.append(h('div', { class: 'panel' }, h('div', { class: 'h2' }, 'Readiness'),
    h('div', { class: 'grid g4' },
      h('div', { class: 'stat' }, h('b', null, Metrics.mastery(['map', 'exits']), h('small', null, '%')), h('span', null, 'Map and exits mastered')),
      h('div', { class: 'stat' }, h('b', null, sa == null ? '–' : sa, h('small', null, '%')), h('span', null, 'Decision score, last 40')),
      h('div', { class: 'stat' }, h('b', null, er == null ? '–' : er, h('small', null, '%')), h('span', null, 'Extraction rate, last 20')),
      h('div', { class: 'stat' }, h('b', null, Metrics.raids().length), h('span', null, 'Raids logged')))));

  /* weak spots */
  const weak = weakItems(6), causes = deathCauses(30).slice(0, 3);
  root.append(h('div', { class: 'grid g2' },
    h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, 'Cards you keep missing'), weak.length ? h('button', { class: 'btn sm', type: 'button', onclick: () => startSession({ ids: weak.map(i => i.id), title: 'Weak cards', back: 'today', minutes: 5, allStages: true }) }, 'Drill these') : null),
      weak.length ? h('ul', { class: 'prose' }, weak.map(i => h('li', null, itemLabel(i)))) : h('p', { class: 'muted' }, 'Nothing yet. Cards you miss twice or more are listed here with a one-click drill.')),
    h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, 'Why you die'), h('button', { class: 'btn sm', type: 'button', onclick: () => App.go('stats') }, 'Open log')),
      causes.length ? h('div', { class: 'stack' }, causes.map(([c, n]) => { const cc = CAUSES.find(x => x[0] === c); return h('div', { class: 'stack tight' }, h('div', { class: 'row between' }, h('b', null, cc ? cc[1] : c), h('span', { class: 'mono small muted' }, n + '×')), h('span', { class: 'small muted' }, cc ? cc[2] : '')); }))
        : h('p', { class: 'muted' }, 'Log your raids and the three causes that cost you most appear here, each with its fix.'))));
};
