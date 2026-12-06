/* ===== Log: raid statistics, death map, coverage, raid list, backup ===== */
function spark(vals) {
  const W = 300, H = 64, n = vals.length; if (n < 2) return h('div', { class: 'small dim' }, T('The trend line appears after two raids.'));
  const X = i => 4 + (i * (W - 8)) / (n - 1), Y = v => H - 6 - (v / 100) * (H - 12);
  const pts = vals.map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1));
  return s('svg', { class: 'spark', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': T('Extraction rate over your last raids, rolling ten-raid window. Latest value {v} percent.', { v: Math.round(vals[n - 1]) }) },
    s('line', { x1: 0, x2: W, y1: Y(50), y2: Y(50), style: { stroke: 'var(--line-2)', 'stroke-dasharray': '3 4' }, 'vector-effect': 'non-scaling-stroke' }),
    s('path', { d: 'M' + pts.join('L') + `L${X(n - 1).toFixed(1)} ${H}L${X(0).toFixed(1)} ${H}Z`, style: { fill: 'var(--cyan)', opacity: '.14' } }),
    s('path', { d: 'M' + pts.join('L'), style: { fill: 'none', stroke: 'var(--cyan)', 'stroke-width': '2' }, 'vector-effect': 'non-scaling-stroke' }),
    s('circle', { cx: X(n - 1), cy: Y(vals[n - 1]), r: 3.5, style: { fill: 'var(--amber-2)' } }));
}
function exportState() { return JSON.stringify({ app: 'sccb', v: 1, exportedAt: new Date().toISOString(), state: App.state }); }
function importState(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return toast(T('That is not a backup file from this app')); }
  if (!o || o.app !== 'sccb' || !o.state) return toast(T('That is not a backup file from this app'));
  /* the file is checked and cleaned first, then merged in one go: a bad file changes nothing */
  const [inS, bad] = cleanState(o.state); if (bad && !isObj(o.state)) return toast(T('That is not a backup file from this app'));
  const st = App.state; let n = 0; const keep = JSON.stringify(st);
  try {
    const have = new Map(st.raids.map(r => [r.id, r])); const touched = [];
    for (const r of inS.raids) { const a = have.get(r.id); if (!a) { st.raids.push(clone(r)); n++; touched.push(r.id); } else if ((r.u || 0) > (a.u || 0)) { Object.assign(a, clone(r)); touched.push(r.id); } }
    st.raids.sort((a, b) => a.t - b.t);
    /* same merge as between two devices: card history, stage, gates, range results, timings and marks are added, never replaced by an older copy */
    foldSrs({ items: inS.srs, hist: inS.hist });
    foldMain(inS);
    for (const id of touched) Sync.mark('raid:' + id);
  } catch (e) { console.warn('import failed', e); App.state = JSON.parse(keep); App.sig = sigOf(App.state); return toast(T('That backup file could not be read. Nothing was changed.')); }
  saveMain(); saveSrs(); buildItems(); toast(T(bad ? 'Backup merged: {n} new raids, plus cards, plan and results. Some damaged entries were skipped.' : 'Backup merged: {n} new raids, plus cards, plan and results', { n })); App.render();
}
App.views.stats = root => {
  const st = App.state, kb = App.kb; const R = Metrics.raids();
  root.append(h('div', { class: 'row between' },
    h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('After-action log')), h('h1', { class: 'h1' }, T('Raid log'))),
    h('div', { class: 'row' }, h('a', { class: 'btn', href: '#playbook' }, T('Playbook')), h('a', { class: 'btn', href: '#coach' }, T('Coach')),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { App.ui.raidTab = 'log'; App.ui.raidForm = null; App.ui.editRaid = null; App.go('raid'); } }, T('Log a raid')))));
  let mv = null;
  if (!R.length) root.append(h('div', { class: 'empty' }, h('p', null, T('No raids logged yet.')), h('p', { class: 'small' }, T('After each raid, spend one minute here. From about ten raids on, this page shows your extraction trend, where and why you die, which spawns and exits you have never played, and what to drill next.'))));
  else {
    const out = R.filter(r => r.result === 'out'), dead = R.filter(r => r.result !== 'out');
    const hauls = out.map(r => r.haul).filter(v => v != null); const net = R.reduce((a, r) => a + (r.result === 'out' ? r.haul || 0 : -(r.cost || 0)), 0);
    const kills = R.map(r => r.kills).filter(v => v != null);
    const roll = R.map((_, i) => { const w = R.slice(Math.max(0, i - 9), i + 1); return (100 * w.filter(r => r.result === 'out').length) / w.length; });
    root.append(h('div', { class: 'panel' },
      h('div', { class: 'grid g4' },
        h('div', { class: 'stat' }, h('b', null, R.length), h('span', null, T('Raids logged'))),
        h('div', { class: 'stat' }, h('b', null, pct(out.length, R.length), h('small', null, '%')), h('span', null, T('Extraction rate, all'))),
        h('div', { class: 'stat' }, h('b', null, Metrics.extractRate(20), h('small', null, '%')), h('span', null, T('Extraction rate, last 20'))),
        h('div', { class: 'stat' }, h('b', null, hauls.length ? fmtK(hauls.reduce((a, b) => a + b, 0) / hauls.length) : '–'), h('span', null, T('Average value per extraction'))),
        h('div', { class: 'stat' }, h('b', null, fmtK(net / R.length)), h('span', null, T('Net per raid (value out minus kit lost)'))),
        h('div', { class: 'stat' }, h('b', null, kills.length ? (kills.reduce((a, b) => a + b, 0) / Math.max(1, dead.length)).toFixed(1) : '–'), h('span', null, T('Player kills per death'))),
        h('div', { class: 'stat' }, h('b', null, Metrics.spawnsSeen(), h('small', null, '/' + kb.spawns.length)), h('span', null, T('Spawns played'))),
        h('div', { class: 'stat' }, h('b', null, Metrics.exitsUsed(), h('small', null, '/' + kb.extracts.length)), h('span', null, T('Exits used')))),
      h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Extraction rate, rolling 10 raids (dashed line = 50%)')), spark(roll))));

    const causes = deathCauses(); const maxC = causes.length ? causes[0][1] : 1; const pts = R.filter(r => r.result === 'dead' && r.at).map(r => r.at);
    const host = h('div');
    root.append(h('div', { class: 'grid g2' },
      h('div', { class: 'panel' }, h('div', { class: 'h2' }, T('Why you die')),
        causes.length ? h('div', { class: 'stack' }, causes.map(([c, n]) => { const cc = CAUSES.find(x => x[0] === c); const pr = kb.principles.filter(p => (p.causes || []).includes(c));
          return h('div', { class: 'stack tight' }, h('div', { class: 'hbar' }, h('span', null, cc ? T(cc[1]) : c), h('div', { class: 'track' }, h('i', { style: { '--v': pct(n, maxC) + '%' } })), h('span', { class: 'n' }, n)),
            h('div', { class: 'row' }, h('span', { class: 'small muted grow' }, cc ? T(cc[2]) : ''), pr.slice(0, 1).map(p => h('button', { class: 'btn sm', type: 'button', onclick: () => startSession({ filter: i => i.type === 'scenario' && i.ref.principle === p.id, title: p.name, back: 'stats', allStages: true, minutes: 5 }) }, T('Drill'))))); }))
          : h('p', { class: 'muted' }, T('No deaths logged. Either you are very good or you are not logging them.'))),
      h('div', { class: 'panel' }, h('div', { class: 'h2' }, T('Where you die')), pts.length ? host : h('p', { class: 'muted' }, T('Tap the death spot on the map when you log a death and the pattern shows up here.')))));
    if (pts.length) { mv = new MapView(host, { small: true }); mv.setAreas(kb.areas); mv.setHeat(pts); }

    /* coverage matrix */
    if (kb.spawns.length && kb.extracts.length) {
      const cell = (sp, ex) => out.filter(r => r.spawn === sp.id && r.exit === ex.id).length;
      root.append(h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, T('Experience coverage')), h('span', { class: 'small dim' }, T('Extractions by spawn and exit. Empty cells are experience you do not have yet.'))),
        h('div', { class: 'scroll-x' }, h('table', { class: 'tbl matrix' },
          h('thead', null, h('tr', null, h('th', { style: { 'text-align': 'left' } }, T('Spawn')), kb.extracts.map((e, i) => h('th', { title: nm(e) }, 'E' + (i + 1))), h('th', null, T('Raids')), h('th', null, T('Out %')))),
          h('tbody', null, kb.spawns.map(sp => { const rs = R.filter(r => r.spawn === sp.id); return h('tr', null, h('td', { style: { 'text-align': 'left', border: '0' } }, nm(sp)),
            kb.extracts.map(ex => { const n = cell(sp, ex); return h('td', { class: n === 0 ? 'z' : n === 1 ? 'h1' : n < 4 ? 'h2' : 'h3' }, n || '·'); }),
            h('td', null, rs.length), h('td', null, rs.length ? pct(rs.filter(r => r.result === 'out').length, rs.length) + '%' : '–')); })))),
        h('div', { class: 'small dim' }, kb.extracts.map((e, i) => 'E' + (i + 1) + ' ' + nm(e)).join(' · '))));
    }

    /* raid list */
    const row = r => {
      const del = h('button', { class: 'btn sm ghost', type: 'button' }, T('Delete'));
      del.addEventListener('click', () => { if (del.dataset.arm) { r.del = true; saveRaid(r); toast(T('Raid deleted')); App.render(); } else { del.dataset.arm = '1'; del.textContent = T('Really delete?'); del.classList.add('danger'); setTimeout(() => { delete del.dataset.arm; del.textContent = T('Delete'); del.classList.remove('danger'); }, 3500); } });
      const d = new Date(r.t);
      return h('tr', null,
        h('td', { class: 'mono small' }, dayKey(r.t).slice(5) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')),
        h('td', null, refName(r.spawn) || '–'), h('td', null, SQUAD_NAME[r.squad] || ''),
        h('td', null, h('span', { class: 'pill ' + (r.result === 'out' ? 'good' : 'bad') }, r.result === 'out' ? T('out') : r.result === 'dead' ? T('dead') : T('mia'))),
        h('td', null, r.result === 'out' ? refName(r.exit) : T(CAUSE_NAME[r.cause] || '')), h('td', { class: 'n' }, r.haul != null ? fmtK(r.haul) : ''), h('td', { class: 'small muted' }, r.note || ''),
        h('td', null, h('div', { class: 'row', style: { 'flex-wrap': 'nowrap' } }, h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { App.ui.editRaid = r.id; App.ui.raidForm = null; App.ui.raidTab = 'log'; App.go('raid'); } }, T('Edit')), del)));
    };
    root.append(h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, T('Raids')), h('span', { class: 'small dim' }, T('Newest first, last 40'))),
      h('div', { class: 'scroll-x' }, h('table', { class: 'tbl raids' }, h('thead', null, h('tr', null, ['When', 'Spawn', 'Squad', 'Result', 'Exit or cause', 'Value', 'Lesson', ''].map((t, i) => h('th', { class: i === 5 ? 'n' : '' }, t && T(t))))),
        h('tbody', null, R.slice(-40).reverse().map(row))))));
  }
  /* backup */
  const file = h('input', { type: 'file', id: 'imp-file', accept: '.json,application/json', 'aria-label': T('Backup file to import') });
  file.addEventListener('change', () => { const f = file.files && file.files[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => importState(String(fr.result)); fr.readAsText(f); });
  const area = h('textarea', { id: 'exp-text', readonly: true, hidden: true, 'aria-label': T('Backup text') });
  root.append(h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, T('Backup')), h('span', { class: 'sync small dim', 'data-s': syncShown(Sync.status) === 'nosave' ? 'error' : Sync.status }, h('i'), h('span', null, SYNC_TEXT[syncShown(Sync.status)]))),
    h('p', { class: 'small muted' }, T('Progress is saved in this browser and, when the page is open inside Claude, in your account so it follows you across devices. A backup file protects against both failing.')),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        const text = exportState();
        const name = 'space-city-bootcamp-' + dayKey() + '.json';
        if (App.caps.dl) { try { await App.caps.dl.save({ filename: name, data: text }); toast(T('Backup saved')); return; } catch (e) { if (e && e.code === 'declined') return; } }
        /* opened as a plain page (not inside Claude): hand the browser a file to download */
        if (!window.claude) { try { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); toast(T('Backup file downloaded')); return; } catch (e) { /* fall through to the text box */ } }
        area.hidden = false; area.value = text; area.focus(); area.select(); toast(T('Copy this text and keep it in a file'));
      } }, T('Make a backup')),
      h('label', { class: 'f', style: { 'max-width': '320px' } }, T('Restore from a backup file'), file)), area));
  return () => { if (mv) mv.destroy(); };
};
