// Regression checks for the bugs the independent code review found (2026-12-03).
//   node app/test/fixes.js
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.tools', 'browsers');
const { chromium } = require(path.join(ROOT, '.tools', 'node_modules', 'playwright-core'));
const PAGE = 'file://' + path.join(ROOT, 'app', 'dist', 'standalone.html');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu'] });
  const problems = []; const ok = (c, msg) => { console.log((c ? '  ok   ' : '  FAIL ') + msg); if (!c) problems.push(msg); };
  const open = async (vp, touch) => {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: !!touch, isMobile: !!touch });
    const page = await ctx.newPage();
    page.on('pageerror', e => problems.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    await page.goto(PAGE); await page.waitForSelector('.h1'); await page.waitForTimeout(300);
    return { ctx, page };
  };
  const go = async (page, name) => { await page.evaluate(n => { location.hash = '#' + n; }, name); await page.waitForTimeout(300); };

  // ---------- desktop ----------
  let { ctx, page } = await open({ width: 1366, height: 860 });
  // routes in the Atlas sheet
  await go(page, 'atlas');
  const withRoute = await page.evaluate(() => { const A = window.SCCB.App; const r = A.kb.routes[0]; return r ? r.from : null; });
  await page.evaluate(id => window.SCCB.App.ui.atlasPick(id), withRoute); await page.waitForTimeout(300);
  const sheetText = await page.locator('.sheet').textContent();
  ok(!/\[object /.test(sheetText) && await page.locator('.sheet details.acc').count() >= 1, 'Atlas detail lists routes as openable rows (' + withRoute + ')');
  // empty search + Enter selects nothing
  await page.evaluate(() => window.SCCB.App.ui.atlasPick(null)); await page.locator('#atlas-q').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok(await page.evaluate(() => window.SCCB.App.ui.atlasSel) == null, 'Enter in an empty search box selects nothing');
  // layer chip keeps keyboard focus
  await page.locator('.layers .chip').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('chip')), 'Atlas layer chip keeps focus after toggling');
  // due badge hidden when nothing is due
  ok(await page.evaluate(() => { const b = document.querySelector('.rail [data-due]'); return !!b && getComputedStyle(b).display === 'none'; }), 'the "due" badge is hidden when nothing is due');
  // playbook filter hides panels, and "Check in game" rows have real titles
  await go(page, 'playbook');
  await page.locator('.tabsbar button', { hasText: 'Principles' }).click(); await page.waitForTimeout(200);
  await page.locator('#pb-q').fill('zzzzqq'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => [...document.querySelectorAll('#main .card-list > .panel')].every(e => getComputedStyle(e).display === 'none')), 'Playbook filter hides the principle cards that do not match');
  await page.locator('#pb-q').fill(''); await page.locator('.tabsbar button', { hasText: 'Check in game' }).click(); await page.waitForTimeout(250);
  const titles = await page.locator('#main details.acc > summary').allTextContents();
  ok(titles.length > 0 && !titles.some(t => /^\?/.test(t.trim())), '"Check in game" rows are titled (' + titles.length + ' rows)');
  // Train chip keeps focus after re-render
  await go(page, 'train'); await page.locator('.chip', { hasText: '20 min' }).first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => document.activeElement && /20 min/.test(document.activeElement.textContent || '')), 'Train chip keeps focus after it re-draws the view');
  // range drill stays open after saving a result
  const rd = page.locator('details.acc', { has: page.locator('input[type=number]') }).first();
  if (await rd.count()) {
    await rd.locator('summary').click(); await rd.locator('input[type=number]').fill('12'); await rd.locator('button', { hasText: 'Save result' }).click(); await page.waitForTimeout(250);
    ok(await page.evaluate(() => [...document.querySelectorAll('#main details.acc')].some(d => d.open && d.querySelector('input[type=number]'))), 'range drill stays open after "Save result"');
  }
  // extra practice does not climb steps (logic 3)
  const steps = await page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const ids = [...App.items.values()].filter(i => i.type === 'mcq').slice(0, 2).map(i => i.id); const now = Date.now();
    for (const id of ids) App.state.srs[id] = { s: 0, n: 1, l: 0, d: now + 30000, t: now, g: 1 };
    startSession({ ids, maxNew: 0, minutes: 1, allStages: true });
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (let k = 0; k < 6; k++) { const right = [...document.querySelectorAll('.opt:not([disabled])')]; if (!right.length) { const n = document.querySelector('[data-next]'); if (n) n.click(); await sleep(60); continue; }
      const c = App.items.get(ids.find(id => document.querySelector('.q').textContent === App.items.get(id).ref.q)); const b = right.find(x => x.textContent.includes(c.ref.a)) || right[0]; b.click(); await sleep(60); const n = document.querySelector('[data-next]'); if (n) n.click(); await sleep(60); }
    return ids.map(id => App.state.srs[id].s);
  });
  ok(steps.every(s => s === 0), 'cards answered before they are due keep their step (' + steps.join(',') + ')');
  // End within the auto-advance window does not count the session twice, and leaving by the menu counts it once
  const counted = await page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms));
    location.hash = '#today'; await sleep(300);   // closes the session of the previous check, which counts its answers
    const key = Object.keys(App.state.plan.days).sort().pop(); const ans0 = key ? App.state.plan.days[key].ans : 0;
    startSession({ types: ['mcq'], minutes: 1, allStages: true }); await sleep(300);   // answers within 250 ms of a card appearing are ignored (double-click guard)
    for (let k = 0; k < 2; k++) { const n = document.querySelector('[data-next]'); if (n) { n.click(); await sleep(300); } const o = document.querySelector('.opt:not([disabled])'); if (o) { o.click(); await sleep(60); } }
    location.hash = '#atlas'; await sleep(300);
    const k2 = Object.keys(App.state.plan.days).sort().pop(); return App.state.plan.days[k2].ans - ans0;
  });
  ok(counted >= 1 && counted <= 2, 'leaving a session through the menu still counts its answers (' + counted + ')');
  // keyboard answer on the "tap it" drill
  const kb = await page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const now = Date.now(); const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (const i of App.items.values()) if (i.type === 'name') App.state.srs[i.id] = { s: 3, n: 1, l: 0, d: now + 3600e3, t: now, g: 2 };
    startSession({ types: ['point'], minutes: 1, allStages: true }); await sleep(150);
    return { focused: document.activeElement && document.activeElement.classList.contains('map') };
  });
  await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  ok(kb.focused && await page.locator('.fb').count() === 1, 'the "tap it" drill can be answered from the keyboard (Enter commits the centre)');
  await page.evaluate(() => window.SCCB.App.go('today')); await page.waitForTimeout(200);
  // edit an old raid, leave, then "Log a raid" must be a blank form
  const blank = await page.evaluate(async () => {
    const { App } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms));
    App.state.raids.push({ id: 'r-old', t: Date.now() - 864e5, u: 1, spawn: App.kb.spawns[0].id, squad: 'solo', result: 'out', exit: App.kb.extracts[0].id, haul: 5, mission: 'ms-keep', missionOk: false });
    App.ui.editRaid = 'r-old'; App.ui.raidForm = null; App.ui.raidTab = 'log'; location.hash = '#raid'; await sleep(300);
    const editing = /Save changes/.test(document.getElementById('main').textContent);
    location.hash = '#today'; await sleep(300); App.ui.raidTab = 'log'; location.hash = '#raid'; await sleep(300);
    return { editing, after: /Save changes/.test(document.getElementById('main').textContent), edit: App.ui.editRaid };
  });
  ok(blank.editing && !blank.after && !blank.edit, 'an abandoned raid edit does not leak into the next "Log a raid"');
  // unconfirmed card: tag and one-tap marking in the feedback
  const loose = await page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms));
    const held = [...App.items.values()].filter(i => (i.type === 'mcq' || i.type === 'flash' || i.type === 'scenario') && !i.ref.ai && (i.ref.verify || i.ref.conf === 'low')).length;
    App.state.settings.loose = true; window.SCCB.buildItems();
    const it = [...App.items.values()].find(i => i.type === 'mcq' && (i.ref.verify || i.ref.conf === 'low')); if (!it) return { none: true, held };
    startSession({ ids: [it.id], minutes: 1, allStages: true }); await sleep(320);
    const tag = !!document.querySelector('.q-sub .pill.warn'); document.querySelector('.opt:not([disabled])').click(); await sleep(120);
    const row = document.querySelector('.fb .checkrow'); const btn = row && [...row.querySelectorAll('button')].find(b => /Wrong in game/.test(b.textContent)); if (btn) btn.click(); await sleep(120);
    return { held, tag, row: !!row, off: !App.items.has(it.id), mark: App.state.facts[it.ref.id] && App.state.facts[it.ref.id].v };
  });
  ok(!loose.none && loose.held === 0, 'unconfirmed cards and scenarios wait on the scouting list by default (' + loose.held + ' in the drills)');
  ok(!loose.none && loose.tag && loose.row && loose.off && loose.mark === 'wrong', 'with "drill unconfirmed" on, such a card shows its tag and can be switched off from the feedback ' + JSON.stringify(loose));
  const fixd = await page.evaluate(() => {
    const { App, buildItems, markFact, checkList } = window.SCCB; App.state.settings.loose = false; buildItems();
    const cards = checkList().filter(o => o.q && !App.state.facts[o.id]); const a = cards[0], b = cards[1];
    const before = [App.items.has('cd:' + a.id), App.items.has('cd:' + b.id)];
    markFact(a.id, 'ok'); markFact(b.id, 'wrong', 'opens at minute 7');
    const ib = App.items.get('cd:' + b.id);
    return { before, a: App.items.has('cd:' + a.id), bType: ib && ib.type, bAns: ib && ib.ref.a, list: checkList().length };
  });
  ok(!fixd.before[0] && !fixd.before[1] && fixd.a && fixd.bType === 'flash' && fixd.bAns === 'opens at minute 7', 'confirming a fact puts its card in the drills; correcting it makes the card teach the learner\'s own answer ' + JSON.stringify(fixd));
  await ctx.close();

  // ---------- phone ----------
  ({ ctx, page } = await open({ width: 400, height: 820 }, true));
  await go(page, 'atlas');
  const sp = await page.evaluate(() => window.SCCB.App.kb.spawns[4].id);
  const box = await page.locator('.map [data-id="' + sp + '"] .hit').first().boundingBox();
  if (box) { await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(900); }
  const pos = await page.evaluate(() => { const s = document.querySelector('.sheet').getBoundingClientRect(); const m = document.querySelector('.map').getBoundingClientRect(); return { sheetTop: Math.round(s.top), mapTop: Math.round(m.top), vh: innerHeight, sel: window.SCCB.App.ui.atlasSel }; });
  ok(!!box && pos.sel === sp && pos.sheetTop < pos.vh - 57 - 80 && pos.mapTop >= -4, 'phone: after a map tap the map and the start of the detail are both on screen ' + JSON.stringify(pos));
  await ctx.close(); await browser.close();
  console.log(problems.length ? 'FIXES: ' + problems.length + ' problem(s)\n  ' + problems.join('\n  ') : 'FIXES: OK');
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('FIXES CRASH', e); process.exit(2); });
