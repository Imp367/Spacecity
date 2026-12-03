// Regression checks for the quality audit of 2026-12-03 (testing, learner experience, scheduler simulation, code review).
//   node app/test/v3.js
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.tools', 'browsers');
const { chromium } = require(path.join(ROOT, '.tools', 'node_modules', 'playwright-core'));
const PAGE = 'file://' + path.join(ROOT, 'app', 'dist', 'standalone.html');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu'] });
  const problems = []; const ok = (c, msg) => { console.log((c ? '  ok   ' : '  FAIL ') + msg); if (!c) problems.push(msg); };
  const open = async (vp, opts = {}) => {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: !!opts.touch, isMobile: !!opts.touch });
    const page = await ctx.newPage();
    if (!opts.quiet) { page.on('pageerror', e => problems.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); }); }
    if (opts.clock) await page.clock.install({ time: new Date('2026-12-07T09:00:00') });
    if (opts.init) await page.addInitScript(opts.init);
    await page.goto(PAGE); await page.waitForSelector('.h1');
    /* The fake clock is paused: time moves only with page.clock.runFor(). An unpaused one also follows real time and can step back after a manual
       advance; performance.now() then goes backwards and the app's 250 ms double-click guard swallows a click (a test artefact, seen once here). */
    if (opts.clock) { await page.clock.pauseAt(new Date('2026-12-07T09:00:05')); await page.clock.runFor(400); } else await page.waitForTimeout(300);
    return { ctx, page };
  };

  // ---------- the menu leaves a running session, also through the section it was started from ----------
  let { ctx, page } = await open({ width: 1366, height: 860 });
  await page.evaluate(() => { location.hash = '#train'; }); await page.waitForTimeout(250);
  await page.locator('button', { hasText: 'Start session' }).click(); await page.waitForTimeout(200);
  const inSess = await page.locator('.sess-top').count();
  await page.locator('.rail a[data-nav="train"]').click(); await page.waitForTimeout(250);
  ok(inSess === 1 && await page.locator('.sess-top').count() === 0 && await page.evaluate(() => !document.body.classList.contains('in-session')), 'the menu entry of the current section leaves a running session');

  // ---------- schedule rules (pure state checks) ----------
  const sched = await page.evaluate(() => {
    const { App, SRS } = window.SCCB; const now = Date.now(); const out = {};
    const card = [...App.items.values()].find(i => i.type === 'mcq').id; const scen = [...App.items.values()].find(i => i.type === 'scenario').id;
    // first clean answer: a confirming test two minutes later, then the ten-minute step
    delete App.state.srs[card]; SRS.grade(card, 2, 1000); let r = App.state.srs[card]; out.first = [r.s, r.q, Math.round((r.d - Date.now()) / 1000)];
    r.d = Date.now() - 1; SRS.grade(card, 2, 1000); r = App.state.srs[card]; out.second = [r.s, Math.round((r.d - Date.now()) / 1000)];
    // asked before it is due: nothing moves
    const d0 = r.d, s0 = r.s; SRS.grade(card, 2, 1000); out.early = [App.state.srs[card].s === s0, App.state.srs[card].d === d0];
    // right but slow: the first one is confirmed like a clean answer; after that a slow answer repeats the same gap once, and the second slow answer running climbs (early steps only)
    const sec = () => Math.round((App.state.srs[card].d - Date.now()) / 1000), again = g => { App.state.srs[card].d = Date.now() - 1; SRS.grade(card, g, g === 1 ? 9000 : 1000); return App.state.srs[card]; };
    App.state.srs[card] = { s: 0, n: 0, l: 0, d: now - 1, t: now - 60000, g: 1 }; SRS.grade(card, 1, 9000); r = App.state.srs[card]; out.slow = [r.s, r.q, sec()];
    r = again(1); out.slow2 = [r.s, sec()]; r = again(1); out.slow2b = [r.s, sec()];          // confirm test slow: two minutes again; slow once more: the ten-minute step
    r = again(1); out.slow2c = [r.s, sec()]; r = again(2); out.slow2d = [r.s, sec()];         // ten-minute test slow: ten minutes again; then fast: the one-hour step
    App.state.srs[card] = { s: 3, q: 1, w: 1, n: 6, l: 0, d: now - 1, t: now - 7 * 3600e3, g: 1 }; r = again(0); r = again(1); out.slow2e = [r.s, r.w, sec()];   // a miss clears the slow mark: two steps down, and the next slow answer repeats its gap
    App.state.srs[card] = { s: 3, q: 1, n: 5, l: 0, d: now - 1, t: now - 7 * 3600e3, g: 2 }; SRS.grade(card, 1, 9000); r = again(1); out.slow3 = r.s; out.mastered = SRS.mastered(card);
    // a scenario record from version 2 (counted on the fact ladder) is moved down three steps, and a step beyond the ladder cannot produce a broken date
    const [mig] = window.SCCB.t.cleanState({ v: 1, srs: { 'sn:x': { s: 4, n: 3, l: 0, d: now, t: now, g: 2 }, 'cd:y': { s: 4, n: 3, l: 0, d: now, t: now, g: 2 } } }); out.mig = [mig.srs['sn:x'].s, mig.srs['cd:y'].s, mig.sv];
    App.state.srs[scen] = { s: 9, n: 3, l: 0, d: now - 1, t: now - 864e5, g: 2 }; SRS.grade(scen, 1, null); out.scenClamp = isFinite(App.state.srs[scen].d) && App.state.srs[scen].s <= 5;
    // a miss on a mastered card drops two steps, not to the start
    App.state.srs[card] = { s: 4, q: 1, n: 6, l: 0, d: now - 1, t: now - 864e5, g: 2 }; SRS.grade(card, 0, 3000); out.lapse = App.state.srs[card].s;
    // scenarios: a first best call returns the next day, a bad call after six hours; only first tries and repeats after three days count for the score
    delete App.state.srs[scen]; App.state.hist = App.state.hist.filter(x => !x.id.startsWith('sn:'));
    SRS.grade(scen, 2, null); out.scenRight = Math.round((App.state.srs[scen].d - Date.now()) / 3600e3);
    App.state.srs[scen].d = Date.now() - 1; SRS.grade(scen, 0, null); out.scenWrong = Math.round((App.state.srs[scen].d - Date.now()) / 3600e3);
    out.flags = App.state.hist.filter(x => x.id === scen).map(x => x.f); out.count = window.SCCB.Metrics.scenarioCount(); out.acc = window.SCCB.Metrics.scenarioAcc();
    delete App.state.srs[card]; delete App.state.srs[scen]; App.state.hist = [];
    return out;
  });
  ok(sched.first[0] === 0 && sched.first[1] === 1 && sched.first[2] >= 115 && sched.first[2] <= 121, 'a first clean answer is confirmed two minutes later ' + JSON.stringify(sched.first));
  ok(sched.second[0] === 1 && sched.second[1] >= 595 && sched.second[1] <= 601, 'the confirmed card goes to the ten-minute step ' + JSON.stringify(sched.second));
  ok(sched.early[0] && sched.early[1], 'an answer before the due time leaves the schedule alone');
  const near = (x, v) => x >= v - 5 && x <= v + 1;
  ok(sched.slow[0] === 0 && sched.slow[1] === 1 && near(sched.slow[2], 120), 'a first right but slow answer is confirmed after two minutes ' + JSON.stringify(sched.slow));
  ok(sched.slow2[0] === 0 && near(sched.slow2[1], 120) && sched.slow2b[0] === 1 && near(sched.slow2b[1], 600), 'a slow answer repeats the same gap once, the second slow answer running climbs ' + JSON.stringify([sched.slow2, sched.slow2b]));
  ok(sched.slow2c[0] === 1 && near(sched.slow2c[1], 600) && sched.slow2d[0] === 2 && near(sched.slow2d[1], 3600), 'after a slow answer on the ten-minute step a fast one climbs to the one-hour step ' + JSON.stringify([sched.slow2c, sched.slow2d]));
  ok(sched.slow2e[0] === 1 && sched.slow2e[1] === 1 && near(sched.slow2e[2], 600), 'a miss clears the slow mark: the next slow answer repeats its gap ' + JSON.stringify(sched.slow2e));
  ok(sched.slow3 === 3 && !sched.mastered, 'slow answers never pass the six-hour step: mastered still means right and fast');
  ok(sched.mig.join() === '1,4,3' && sched.scenClamp, 'scenario records from version 2 move to the new, longer steps without breaking ' + JSON.stringify(sched.mig));
  ok(sched.lapse === 2, 'a miss on a mastered card drops two steps, not to the start (step ' + sched.lapse + ')');
  ok(sched.scenRight === 24 && sched.scenWrong === 6, 'scenarios: best call returns after a day, bad call after six hours ' + JSON.stringify([sched.scenRight, sched.scenWrong]));
  ok(sched.flags.join() === '1,0' && sched.count === 1 && sched.acc === 100, 'the decision score counts first tries only, not same-day repeats ' + JSON.stringify([sched.flags, sched.count, sched.acc]));

  // ---------- gates ----------
  const gates = await page.evaluate(() => {
    const { App, Metrics } = window.SCCB; const now = Date.now(); const mk = (i, o) => Object.assign({ id: 'rt' + i, t: now - 1000 * (40 - i), u: now, spawn: App.kb.spawns[0].id, squad: 'solo', result: 'out', kills: 0 }, o);
    App.state.raids = []; for (let i = 0; i < 12; i++) App.state.raids.push(mk(i, { kills: 2 })); for (let i = 12; i < 22; i++) App.state.raids.push(mk(i, { squad: 'mock', kills: 0, clientOk: true, targetOk: i % 2 === 0 }));
    const out = { kpr: Metrics.auto('kpr20'), ok10: Metrics.auto('mock_carry_ok10') }; App.state.raids = []; return out;
  });
  ok(gates.kpr === 2 && gates.ok10 === 5, 'kills per raid ignore carries; a clean delivery needs the promised value ' + JSON.stringify(gates));

  // ---------- merging: clock skew, per-device mission counts, per-setting stamps ----------
  const merge = await page.evaluate(() => {
    const { App } = window.SCCB; const { setMark, saneStamps, mergeMain } = window.SCCB.t; const out = {}; const far = Date.now() + 40 * 864e5;
    App.state.facts.zz = { v: 'wrong', t: far }; setMark(App.state.facts, 'zz', 'ok'); out.mono = App.state.facts.zz.v === 'ok' && App.state.facts.zz.t > far; delete App.state.facts.zz;
    const c = saneStamps({ at: { stage: far }, facts: { a: { v: 'ok', t: far } }, items: { x: { s: 1, d: far, t: far } } }); out.sane = c.at.stage < far && c.facts.a.t < far && c.items.x.t < far && c.items.x.d === far;
    const m = mergeMain({ plan: { done: { m1: { devA: 1 } } }, settings: { lang: 'en', loose: false }, at: { lang: 5, loose: 1 } }, { plan: { done: { m1: { devB: 1 }, m2: 2 } }, settings: { lang: 'zh', loose: true }, at: { lang: 1, loose: 9 } });
    out.done = [Object.values(m.plan.done.m1).reduce((a, b) => a + b, 0), Object.values(m.plan.done.m2).reduce((a, b) => a + b, 0)]; out.settings = [m.settings.lang, m.settings.loose];
    const m2 = mergeMain(m, m); out.idem = JSON.stringify(m2.plan.done) === JSON.stringify(m.plan.done) && m2.settings.lang === m.settings.lang;
    return out;
  });
  ok(merge.mono, 'a new mark is always newer than the one it replaces, even after a clock that ran ahead');
  ok(merge.sane, 'stamps from another copy that lie far in the future are pulled back to now (due dates are left alone)');
  ok(merge.done.join() === '2,2' && merge.settings.join() === 'en,true' && merge.idem, 'missions flown on two devices add up; each setting follows its own newest change ' + JSON.stringify(merge));

  // ---------- a damaged copy or a bad backup never bricks the app ----------
  const bad = await page.evaluate(() => {
    const { App } = window.SCCB; const { cleanState, importState } = window.SCCB.t; const before = JSON.stringify(App.state);
    const [st, flag] = cleanState({ v: 1, raids: {}, hist: null, srs: null, facts: null, plan: { days: null, stage: '2' }, settings: { lang: 5 } });
    const a = Array.isArray(st.raids) && Array.isArray(st.hist) && st.srs && st.facts && st.plan.days && st.plan.stage === 1 && st.settings.lang === 'both' && flag;
    let threw = false; try { importState(JSON.stringify({ app: 'sccb', state: { raids: [{ id: 'zz1', t: 5, kills: '7' }], hist: {}, timings: { 'a>b': 5 }, plan: { stage: '3' } } })); } catch (e) { threw = true; }
    const r = App.state.raids.find(x => x.id === 'zz1'); const b = !threw && (!r || typeof r.kills === 'number') && typeof App.state.plan.stage === 'number';
    App.state = JSON.parse(before); return { a, b };
  });
  ok(bad.a, 'a saved copy with wrong types loads as clean defaults');
  ok(bad.b, 'a damaged backup imports without an error and without wrong types');
  await ctx.close();

  // ---------- storage that refuses to save is reported, and a closed tab keeps the study time ----------
  ({ ctx, page } = await open({ width: 1366, height: 860 }, { quiet: true }));
  const save = await page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const { saveMain } = window.SCCB.t; const sleep = ms => new Promise(r => setTimeout(r, ms)); const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
    saveMain(); const label = document.querySelector('.rail .sync span').textContent; const toast = document.getElementById('toast').textContent;
    Storage.prototype.setItem = real; saveMain(); const after = document.querySelector('.rail .sync span').textContent;
    startSession({ types: ['mcq'], minutes: 1, allStages: true }); await sleep(320);
    for (let k = 0; k < 2; k++) { const o = document.querySelector('.opt:not([disabled])'); if (o) { o.click(); await sleep(80); } const n = document.querySelector('[data-next]'); if (n) { n.click(); await sleep(320); } }
    const day = Object.keys(JSON.parse(localStorage.getItem('sccb.state.v1')).plan.days).sort().pop(); const saved = JSON.parse(localStorage.getItem('sccb.state.v1')).plan.days[day];
    return { label, toast, after, ans: saved ? saved.ans : 0 };
  });
  ok(/Not saved/.test(save.label) && /not storing/.test(save.toast) && /Saved on this device/.test(save.after), 'a refused save is shown in the status line and clears when saving works again ' + JSON.stringify([save.label, save.after]));
  ok(save.ans >= 2, 'answers are banked as the session goes, so a closed tab keeps them (' + save.ans + ')');
  await ctx.close();

  // ---------- new cards: each place is named, then found on the map; a double click does not skip a study card ----------
  ({ ctx, page } = await open({ width: 1366, height: 860 }, { clock: true }));
  await page.evaluate(() => { window.SCCB.App.state.settings.lang = 'en'; window.SCCB.startSession({ minutes: 10, title: 't' }); });
  await page.clock.runFor(300);
  const firstName = await page.locator('.duo-q .q').textContent();
  await page.evaluate(() => { const b = document.querySelector('[data-next]'); b.click(); const b2 = document.querySelector('[data-next]'); if (b2) b2.click(); });   // double click: the second lands on the next study card
  await page.clock.runFor(100);
  const seen1 = await page.evaluate(() => Object.keys(window.SCCB.App.state.srs).length);
  ok(seen1 === 1, 'a double click on "Got it" does not dismiss the next study card unread (' + seen1 + ' studied)');
  // read study cards until the first test comes (about 20 s after the first study card), answer it right, and expect "Tap: <that place>" next
  let guard = 0, kinds = [];
  for (; guard < 12; guard++) {
    const st = await page.evaluate(() => { const S = window.SCCB.App.session; return { type: S.cur.type, id: S.cur.id, intro: !!document.querySelector('[data-next]') && !S.results.length && !document.querySelector('.opt') && !document.querySelector('.map.pick') }; });
    if (!st.intro) break; kinds.push(st.id); await page.clock.runFor(6000); await page.evaluate(() => document.querySelector('[data-next]').click()); await page.clock.runFor(120);
  }
  const test1 = await page.evaluate(() => { const S = window.SCCB.App.session; const right = [...document.querySelectorAll('.opt')].find(b => b.querySelector('.grow').textContent === S.cur.ref.en); return { id: S.cur.id, type: S.cur.type, has: !!right }; });
  await page.clock.runFor(900);
  await page.evaluate(() => { const S = window.SCCB.App.session; [...document.querySelectorAll('.opt')].find(b => b.querySelector('.grow').textContent === S.cur.ref.en).click(); });
  await page.clock.runFor(1000);   // fast and right: moves on by itself
  // keep answering what comes (right names, study cards) until the first "Tap: ..." card: it must be for a place already named, within a few cards
  let after1 = null, steps = 0; const named = [test1.id.slice(3)];
  for (; steps < 10; steps++) {
    const c = await page.evaluate(() => { const S = window.SCCB.App.session; return { id: S.cur.id, type: S.cur.type, intro: !document.querySelector('.opt') && !document.querySelector('.map.pick') }; });
    if (c.type === 'point') { after1 = c; break; }
    await page.clock.runFor(1500);
    if (c.intro) await page.evaluate(() => document.querySelector('[data-next]').click());
    else { named.push(c.id.slice(3)); await page.evaluate(() => { const S = window.SCCB.App.session; [...document.querySelectorAll('.opt')].find(b => b.querySelector('.grow').textContent === S.cur.ref.en).click(); }); }
    await page.clock.runFor(1000);
  }
  ok(kinds.length >= 2 && kinds.length <= 6 && test1.type === 'name' && test1.has, 'the first test follows a few study cards (' + kinds.length + ' read first), not a long list');
  ok(!!after1 && named.includes(after1.id.slice(3)) && steps <= 6, 'a place just named is found on the map within a few cards (' + (after1 ? after1.id : 'none') + ' after ' + steps + ' more cards)');
  ok(/^[A-Z]/.test(firstName), 'study card shows the place name (' + firstName + ')');
  await ctx.close();

  // ---------- the session pauses for a card that needs a few more seconds, and always ends once its time and wrap-up are over ----------
  ({ ctx, page } = await open({ width: 1366, height: 860 }, { clock: true }));
  const two = await page.evaluate(() => {
    const { App, startSession } = window.SCCB; const now = Date.now(); const ids = [...App.items.values()].filter(i => i.type === 'mcq').slice(0, 2).map(i => i.id);
    App.state.srs[ids[0]] = { s: 0, q: 0, n: 1, l: 1, d: now - 1000, t: now - 61000, g: 0 }; App.state.srs[ids[1]] = { s: 0, q: 0, n: 1, l: 1, d: now + 100000, t: now, g: 0 };
    startSession({ ids, minutes: 1, allStages: true, maxNew: 0 }); return ids;
  });
  await page.clock.runFor(400);
  const firstUp = await page.evaluate(() => window.SCCB.App.session.cur && window.SCCB.App.session.cur.id);
  await page.clock.runFor(95000);   // the learner looks away: the minute and its 30-second wrap-up pass with the first card still open
  await page.evaluate(() => { const o = document.querySelector('.opt:not([disabled])'); if (o) o.click(); }); await page.clock.runFor(200);
  await page.evaluate(() => { const n = document.querySelector('[data-next]'); if (n) n.click(); });
  let ended = false; for (let k = 0; k < 20 && !ended; k++) { await page.clock.runFor(1000); ended = await page.evaluate(() => !!window.SCCB.App.session.done); }
  ok(firstUp === two[0] && ended, 'a session ends after its hard stop even when a shaky card was still waiting for its turn');
  await page.evaluate(() => { location.hash = '#today'; }); await page.clock.runFor(300);
  // one study card: the test follows after a short pause with a countdown, not straight away and not never
  const one = await page.evaluate(() => { const { App, startSession } = window.SCCB; const it = [...App.items.values()].find(i => i.type === 'name' && !App.state.srs[i.id]); startSession({ ids: [it.id], minutes: 5, allStages: true }); return it.id; });
  await page.clock.runFor(3000);
  await page.evaluate(() => document.querySelector('[data-next]').click()); await page.clock.runFor(500);
  const paused = await page.evaluate(() => ({ cur: !!window.SCCB.App.session.cur, text: (document.querySelector('#main .empty') || {}).textContent || '', done: !!window.SCCB.App.session.done }));
  let tested = null; for (let k = 0; k < 15 && !tested; k++) { await page.clock.runFor(1000); tested = await page.evaluate(() => { const S = window.SCCB.App.session; return S.cur && document.querySelector('.opt') ? S.cur.id : null; }); }
  ok(!paused.cur && !paused.done && /^Next card in \d+ s\./.test(paused.text) && tested === one, 'a lone study card is tested after a short counted pause (' + paused.text.slice(0, 20) + ')');
  await ctx.close();

  // ---------- answer from memory first, once a card has been met ----------
  ({ ctx, page } = await open({ width: 1366, height: 860 }));
  const recall = await page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms)); const now = Date.now();
    const it = [...App.items.values()].find(i => i.type === 'mcq'); App.state.srs[it.id] = { s: 1, q: 1, n: 2, l: 0, d: now - 1000, t: now - 700000, g: 2 };
    startSession({ ids: [it.id], minutes: 1, allStages: true }); await sleep(320);
    const before = { opts: document.querySelectorAll('.opt').length, reveal: !!document.querySelector('[data-reveal]') };
    document.querySelector('[data-reveal]').click(); await sleep(60);
    const shown = document.querySelectorAll('.opt').length; [...document.querySelectorAll('.opt')].find(b => b.textContent.includes(it.ref.a)).click(); await sleep(60);
    const r = App.state.srs[it.id]; location.hash = '#today'; await sleep(200);
    return { before, shown, step: r.s };
  });
  ok(recall.before.opts === 0 && recall.before.reveal && recall.shown === 4 && recall.step === 2, 'a card answered right before is asked from memory first, then checked against the choices ' + JSON.stringify(recall));

  // ---------- a corrected fact is asked with the learner's own answer; when only scenarios are due they are asked ----------
  const corr = await page.evaluate(async () => {
    const { App, startSession, markFact } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms)); const now = Date.now();
    markFact('f-gear-value', 'wrong', '200,000 Tekniq Alloys');
    const it = App.items.get('cd:c-rules-gear-value'); startSession({ ids: [it.id], minutes: 1, allStages: true }); await sleep(320);
    const shown = !!document.querySelector('[data-reveal]') && /minimum gear value/i.test((document.querySelector('.q') || {}).textContent || '');
    document.querySelector('[data-reveal]').click(); await sleep(60); const taught = (document.querySelector('.cue .h3') || {}).textContent;
    location.hash = '#today'; await sleep(200); markFact('f-gear-value', null); delete App.state.srs[it.id];
    // every card seen and far from due, three scenarios due: a mixed session must serve all three, not stop after one
    for (const i of App.items.values()) App.state.srs[i.id] = { s: 5, q: 1, n: 5, l: 0, d: now + 3 * 864e5, t: now - 1000, g: 2 };
    const sc = [...App.items.values()].filter(i => i.type === 'scenario').slice(0, 3); for (const i of sc) App.state.srs[i.id].d = now - 1000;
    startSession({ minutes: 5, allStages: true }); await sleep(320); let n = 0;
    for (let k = 0; k < 6; k++) { if (!document.querySelector('.sess-top')) break; if (App.session.cur && App.session.cur.type === 'scenario') { n++; document.querySelector('.opt:not([disabled])').click(); await sleep(60); document.querySelector('[data-next]').click(); await sleep(320); } else break; }
    location.hash = '#today'; await sleep(200); for (const id of Object.keys(App.state.srs)) delete App.state.srs[id]; App.state.hist = [];
    return { shown, taught, n };
  });
  ok(corr.shown && corr.taught === '200,000 Tekniq Alloys', 'a fact corrected in "Check in game" is drilled with the learner\'s own answer ' + JSON.stringify([corr.shown, corr.taught]));
  ok(corr.n === 3, 'when only scenarios are due, a mixed session asks all of them (' + corr.n + ' of 3)');

  // ---------- the meeting-place drill never offers a defensible place as a wrong choice ----------
  const mt = await open({ width: 1366, height: 860 });   /* its own page: the next block goes on with the one before */
  const meetBad = await mt.page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms)); const bad = []; let n = 0;
    const areas = [...App.kb.areas].sort((x, y) => y.en.length - x.en.length); /* the choices are areas; longest name first, so a name that starts another cannot shadow it */
    const inBox = (pt, b) => !!(b && Array.isArray(b.bbox) && pt.x >= b.bbox[0] && pt.x <= b.bbox[2] && pt.y >= b.bbox[1] && pt.y <= b.bbox[3]);
    for (const it of [...App.items.values()].filter(i => i.type === 'meet')) {
      for (let rep = 0; rep < 2; rep++) {
        const now = Date.now(); App.state.srs = {}; App.state.srs[it.id] = { s: 0, q: 1, n: 1, l: 0, d: now - 1000, t: now - 200000, g: 2 };
        startSession({ ids: [it.id], minutes: 1, allStages: true }); await sleep(20);
        const names = [...document.querySelectorAll('#main .opt .grow')].map(e => e.textContent); n++;
        const place = App.byId.get(it.c.where), other = App.byId.get(it.c.spawn), back = (other.contacts || []).find(x => x.spawn === it.ref.id);
        const also = back ? App.byId.get(back.where) : null, homes = [App.byId.get((it.ref.near || [])[0]), ...App.kb.areas.filter(x => inBox(it.ref, x))];
        const find = t => areas.find(o => t.startsWith(o.en));
        const wrong = names.map(find).filter(o => o && o !== place);
        if (names.length !== 5 || wrong.length !== 4) bad.push(it.id + ': ' + names.length + ' choices, ' + wrong.length + ' wrong');
        for (const w of wrong) if (w === also || homes.includes(w) || inBox(w, place) || inBox(place, w)) bad.push(it.id + ': offers ' + w.en + ' as wrong (answer ' + place.en + ')');
        location.hash = '#today'; await sleep(20);
      }
    }
    return { n, bad };
  });
  ok(meetBad.n === 56 && !meetBad.bad.length, 'meeting-place drill: 28 questions drawn twice, no wrong choice is the other record\'s place, your own spawn area, or nested with the answer ' + JSON.stringify(meetBad.bad.slice(0, 4)));
  await mt.ctx.close();

  // ---------- the last check before publishing (two more reviewers): what the engine asks, and what it then says ----------
  const lc = await open({ width: 1366, height: 860 }, { clock: true });
  const pri = await lc.page.evaluate(() => {
    const { App, startSession } = window.SCCB; const now = Date.now(); App.state.srs = {}; App.state.hist = []; const mcq = [...App.items.values()].filter(i => i.type === 'mcq');
    mcq.slice(0, 60).forEach((i, k) => { App.state.srs[i.id] = { s: 3, q: 1, n: 5, l: 0, d: now - 3 * 864e5 - k * 1000, t: now - 4 * 864e5, g: 2 }; });   // a backlog: 60 reviews, three days overdue
    App.state.srs[mcq[60].id] = { s: 0, q: 0, n: 3, l: 1, d: now - 1000, t: now - 61000, g: 0 };    // missed a minute ago
    App.state.srs[mcq[61].id] = { s: 1, q: 1, n: 6, l: 2, d: now - 500, t: now - 60500, g: 0 };     // missed on a higher step, dropped two steps
    App.state.srs[mcq[62].id] = { s: 1, q: 1, n: 2, l: 0, d: now - 200, t: now - 600200, g: 2 };    // on the ten-minute step, just due: not shaky
    startSession({ types: ['mcq'], minutes: 2, allStages: true, maxNew: 0 }); const S = App.session;
    return { first: S.cur.id, oldest: mcq[59].id, missed: [mcq[60].id, mcq[61].id], step1: mcq[62].id };
  });
  // answer the backlog, one card every five seconds, until the two minutes are up; then the wrap-up must ask the two missed cards, and nothing else
  const during = [], after = [];
  for (let k = 0; k < 40; k++) {
    const st = await lc.page.evaluate(() => { const S = window.SCCB.App.session; return { done: !!S.done, cur: S.cur && S.cur.id, over: Date.now() >= S.end }; });
    if (st.done) break; if (!st.cur) { await lc.page.clock.runFor(1000); continue; }
    (st.over ? after : during).push(st.cur);
    await lc.page.clock.runFor(4200); await lc.page.evaluate(() => { const S = window.SCCB.App.session; S.ctx.answer(2, 1500, {}); }); await lc.page.clock.runFor(800);
    await lc.page.evaluate(() => { const S = window.SCCB.App.session; if (!S.done && S.answered) { const n = document.querySelector('[data-next]'); if (n) n.click(); } });
  }
  const endTxt = await lc.page.evaluate(() => { const S = window.SCCB.App.session; const r = { done: !!S.done, text: document.querySelector('#main').textContent }; location.hash = '#today'; return r; });
  ok(pri.first === pri.oldest && during.length >= 15 && !during.some(id => pri.missed.includes(id)), 'due cards are asked oldest first: a backlog of reviews is not interrupted (' + during.length + ' reviews before the time was up)');
  ok(after.length >= 2 && pri.missed.every(id => after.includes(id)) && !after.includes(pri.step1) && endTxt.done, 'when the time is up the wrap-up asks the cards missed at their last test, whatever step they dropped to (' + after.length + ' cards asked)');
  await lc.page.clock.runFor(300);
  const stay = await lc.page.evaluate(() => {
    const { App, startSession } = window.SCCB; const now = Date.now(); App.state.srs = {}; const ids = [...App.items.values()].filter(i => i.type === 'mcq').slice(0, 5).map(i => i.id);
    ids.forEach((id, k) => { App.state.srs[id] = { s: 0, q: 0, n: 2, l: 2, d: now + 48000 + k * 1000, t: now - 12000 + k * 1000, g: 0 }; });   // five cards missed 8 to 12 seconds ago: the first is ready again in 18 s
    const set = new Set(ids); startSession({ filter: i => set.has(i.id), minutes: 2, allStages: true, maxNew: 0 }); const S = App.session;
    return { done: !!S.done, cur: !!S.cur, text: (document.querySelector('#main .empty') || {}).textContent || '' };
  });
  await lc.page.clock.runFor(19500);
  const stay2 = await lc.page.evaluate(() => { const S = window.SCCB.App.session; const r = { cur: !!S.cur, done: !!S.done }; location.hash = '#today'; return r; });
  ok(!stay.done && !stay.cur && /^Next card in 1[89] s\./.test(stay.text) && stay2.cur && !stay2.done, 'a learner who has just missed five cards is not sent away: the session waits for them (' + stay.text.slice(0, 19) + ')');
  await lc.page.clock.runFor(300);
  const sent = await lc.page.evaluate(() => {
    const { App, startSession } = window.SCCB; const now = Date.now(); App.state.srs = {}; const id = [...App.items.values()].find(i => i.type === 'mcq').id;
    App.state.srs[id] = { s: 0, q: 0, n: 2, l: 2, d: now + 55000, t: now - 5000, g: 0 };   // one card, ready again in 25 s: not worth a wait
    startSession({ filter: i => i.id === id, minutes: 2, allStages: true, maxNew: 0 }); const r = { done: !!App.session.done, text: document.querySelector('#main').textContent }; location.hash = '#today'; return r;
  });
  ok(sent.done && /1 card still needs another test/.test(sent.text) && !/All caught up/.test(sent.text), 'a session that ends with a half-learned card says so, and does not say "All caught up"');
  await lc.page.clock.runFor(300);
  const drill = await lc.page.evaluate(() => {
    const { App, startSession } = window.SCCB; const now = Date.now(); App.state.srs = {}; const c = [...App.items.values()].filter(i => i.type === 'mcq').slice(0, 4).map(i => i.id);
    App.state.srs[c[0]] = { s: 2, q: 1, n: 5, l: 3, d: now + 3e6, t: now - 6e5, g: 2 }; App.state.srs[c[1]] = { s: 2, q: 1, n: 5, l: 3, d: now + 3e6, t: now - 6e5, g: 2 };   // not due for 50 minutes
    App.state.srs[c[2]] = { s: 1, q: 1, n: 4, l: 2, d: now - 1000, t: now - 601000, g: 2 };   // due
    App.state.srs[c[3]] = { s: 3, q: 1, n: 6, l: 2, d: now + 9e6, t: now - 9e6, g: 2 };       // not due for hours
    startSession({ ids: c, minutes: 5, allStages: true, title: 'Weak cards' }); const S = App.session; const seen = [];
    for (let k = 0; k < 8 && !S.done && S.cur; k++) { seen.push(S.cur.id); S.ctx.answer(2, 1500, {}); document.querySelector('[data-next]').click(); }
    const r = { seen, all: c, kept: App.state.srs[c[0]].d === now + 3e6 && App.state.srs[c[0]].s === 2 && App.state.srs[c[3]].s === 3, climbed: App.state.srs[c[2]].s === 2, done: !!S.done }; location.hash = '#today'; return r;
  });
  const mixed = await lc.page.evaluate(() => {
    const { App, startSession } = window.SCCB; const now = Date.now(); App.state.srs = {}; const all = [...App.items.values()];
    const c = [...all.filter(i => i.type === 'mcq').slice(0, 2), ...all.filter(i => i.type === 'scenario').slice(0, 3)].map(i => i.id);
    c.forEach(id => { App.state.srs[id] = id.startsWith('sn:') ? { s: 1, n: 3, l: 2, d: now + 5e7, t: now - 5e7, g: 2 } : { s: 2, q: 1, n: 5, l: 3, d: now + 3e6, t: now - 6e5, g: 2 }; });
    startSession({ ids: c, minutes: 5, allStages: true, title: 'Weak cards' }); const S = App.session; const seen = [];
    for (let k = 0; k < 9 && !S.done && S.cur; k++) { seen.push(S.cur.id); S.ctx.answer(2, 1500, {}); document.querySelector('[data-next]').click(); }
    const r = { seen, n: c.length, done: !!S.done }; location.hash = '#today'; return r;
  });
  ok(mixed.seen.length === 5 && new Set(mixed.seen).size === 5 && mixed.done, 'a hand-picked list with three scenarios in it shows all of them, not only the first (' + mixed.seen.filter(x => x.startsWith('sn:')).length + ' scenarios)');
  await lc.page.clock.runFor(300);
  ok(drill.seen[0] === drill.all[2] && drill.seen.length === 4 && new Set(drill.seen).size === 4 && drill.kept && drill.climbed && drill.done, 'a drill over a hand-picked list asks every card once; a right answer before the due time leaves that card\'s schedule alone ' + JSON.stringify(drill.seen.length));
  await lc.page.clock.runFor(300);
  const sane = await lc.page.evaluate(() => {
    const { App, SRS } = window.SCCB; const now = Date.now();
    const [st] = window.SCCB.t.cleanState({ v: 1, sv: 3, srs: { 'cd:a': { s: 12, n: 3, l: 0, d: now, t: now, g: 2 }, 'cd:b': { s: 2, n: 3, l: 0, d: now, g: 2 }, 'sn:c': { s: 9, n: 3, l: 0, d: now, t: now, g: 2 }, 'cd:d': { n: 1, l: 0, d: now, t: now, g: 2 } } });
    const card = [...App.items.values()].find(i => i.type === 'mcq').id; App.state.srs = {}; App.state.srs[card] = { s: 12, n: 3, l: 0, d: now - 1, t: now - 1000, g: 2 }; SRS.grade(card, 1, 9000);
    const r = App.state.srs[card]; const fin = isFinite(r.d) && r.s <= 8; App.state.srs = {}; App.state.hist = [];
    return { a: st.srs['cd:a'].s, bt: isFinite(st.srs['cd:b'].t), c: st.srs['sn:c'].s, d: st.srs['cd:d'].s, fin };
  });
  ok(sane.a === 8 && sane.bt && sane.c === 5 && sane.d === 0 && sane.fin, 'a record with a step off the ladder or without an answer time is repaired, never a broken due date ' + JSON.stringify(sane));
  const fl = await lc.page.evaluate(() => {
    const { App, startSession } = window.SCCB; const it = [...App.items.values()].find(i => i.type === 'flash'); const now = Date.now();
    App.state.srs[it.id] = { s: 0, q: 1, n: 1, l: 0, d: now - 1000, t: now - 200000, g: 2 }; startSession({ ids: [it.id], minutes: 2, allStages: true });
    document.querySelector('[data-reveal]').click(); return document.querySelectorAll('#main .opt').length;
  });
  await lc.page.clock.runFor(400);
  const fl2 = await lc.page.evaluate(() => { document.querySelector('[data-reveal]').click(); const n = document.querySelectorAll('#main .opt').length; location.hash = '#today'; window.SCCB.App.state.srs = {}; return n; });
  ok(fl === 0 && fl2 >= 2, 'self-check card: a click in the first quarter second (a second Enter meant for the card before) does not reveal the answer');
  await lc.page.clock.runFor(400);
  const gateTxt = await lc.page.evaluate(() => { window.SCCB.App.go('today'); return document.querySelector('#main').textContent; });
  ok(/Exit cards mastered\s*0% \/ 90%/.test(gateTxt) && !/mastered\s*0 \/ 90/.test(gateTxt), 'gates measured as a share show the percent sign (0% / 90%)');
  await lc.ctx.close();

  // ---------- outside Claude the browser's own voice reads the callouts ----------
  const vo = await open({ width: 1366, height: 860 }, { init: () => {
    window.__spoken = []; window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speaking: false, pending: false, getVoices: () => [{ lang: 'zh-CN' }, { lang: 'en-US' }], addEventListener() {}, cancel() { window.__spoken.push(['cancel']); }, speak(u) { window.__spoken.push([u.text, u.lang, u.rate]); setTimeout(() => u.onend && u.onend(), 0); } } });
  } });
  await vo.page.evaluate(() => { location.hash = '#train'; }); await vo.page.waitForTimeout(300);
  const chip = await vo.page.evaluate(() => { const c = [...document.querySelectorAll('.chip')].find(x => /Spoken callouts/.test(x.textContent)); if (c) c.click(); return c ? c.textContent : ''; });
  await vo.page.waitForTimeout(200);
  const said = await vo.page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms)); const it = [...App.items.values()].find(i => i.type === 'name' && i.ref.zh);
    App.state.settings.audioLang = 'zh'; startSession({ ids: [it.id], minutes: 2, allStages: true }); await sleep(150); const zh = window.__spoken.filter(x => x.length === 3).slice(-1)[0];
    location.hash = '#today'; await sleep(150); App.state.settings.audioLang = 'en'; startSession({ ids: [it.id], minutes: 2, allStages: true }); await sleep(150); const en = window.__spoken.filter(x => x.length === 3).slice(-1)[0];
    location.hash = '#today'; await sleep(100); return { on: App.state.settings.audio, zh, en, name: [it.ref.en, it.ref.zh, (it.ref.slang || [])[0]] };
  });
  ok(/browser voice/.test(chip) && said.on === true && said.zh && said.zh[1] === 'zh-CN' && [said.name[1], said.name[2]].includes(said.zh[0]) && said.en && said.en[1] === 'en-US' && said.en[0] === said.name[0],
    'a plain web page offers spoken callouts with the browser\'s voice and speaks the place name in the chosen language ' + JSON.stringify([said.zh, said.en]));
  await vo.ctx.close();
  // a browser with the speech API but no voice does not offer the toggle; a callout that fails is shown in writing
  const mute = await open({ width: 1366, height: 860 }, { init: () => { window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => [], addEventListener() {}, cancel() {}, speak() {} } }); } });
  await mute.page.evaluate(() => { location.hash = '#train'; }); await mute.page.waitForTimeout(300);
  const noChip = await mute.page.evaluate(() => ![...document.querySelectorAll('.chip')].some(x => /Spoken callouts/.test(x.textContent)));
  await mute.ctx.close();
  const brk = await open({ width: 1366, height: 860 }, { init: () => { window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => [{ lang: 'en-US' }], addEventListener() {}, cancel() {}, speak(u) { setTimeout(() => u.onerror && u.onerror(), 0); } } }); } });
  const shown = await brk.page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms)); const it = [...App.items.values()].find(i => i.type === 'point'); const now = Date.now();
    App.state.settings.audio = true; App.state.srs[it.id] = { s: 0, q: 1, n: 1, l: 0, d: now - 1000, t: now - 200000, g: 2 }; startSession({ ids: [it.id], minutes: 2, allStages: true });
    const before = document.querySelector('#main .q').textContent; await sleep(120); const after = document.querySelector('#main .q').textContent; location.hash = '#today'; return { before, after, name: it.ref.en };
  });
  ok(noChip && /^Listen/.test(shown.before) && shown.after.startsWith('Tap: ') && shown.after.includes(shown.name), 'no voice installed: no toggle; a callout that cannot be spoken is shown in writing (' + shown.after.slice(0, 30) + ')');
  await brk.ctx.close();

  // ---------- a mixed session shows at most one scenario in eight cards; the exit drill offers short forms ----------
  const mix = await page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms)); const now = Date.now(); const seq = [];
    // reviews (fact cards on the one-hour step) and scenarios are all due, the scenarios the most overdue
    for (const i of App.items.values()) if (i.type === 'scenario' || i.type === 'mcq') App.state.srs[i.id] = i.type === 'scenario' ? { s: 0, n: 1, l: 0, d: now - 90000, t: now - 9e6, g: 1 } : { s: 2, q: 1, n: 3, l: 0, d: now - 5000, t: now - 4e6, g: 2 };
    startSession({ types: ['scenario', 'mcq'], minutes: 2, allStages: true, maxNew: 0 }); await sleep(300);
    for (let k = 0; k < 18; k++) { seq.push(App.session.cur.type); const rv = document.querySelector('[data-reveal]'); if (rv) { rv.click(); await sleep(30); } const o = document.querySelector('.opt:not([disabled])'); if (o) o.click(); await sleep(40); const n = document.querySelector('[data-next]'); if (n) n.click(); await sleep(290); }
    location.hash = '#today'; await sleep(200);
    for (const id of Object.keys(App.state.srs)) delete App.state.srs[id]; App.state.hist = [];
    const sh = App.kb.extracts.map(e => e.short || ''); return { seq, sh };
  });
  let worst = 99; for (let i = 0; i < mix.seq.length; i++) if (mix.seq[i] === 'scenario') { const j = mix.seq.indexOf('scenario', i + 1); if (j > 0) worst = Math.min(worst, j - i); }
  ok(mix.seq.filter(x => x === 'scenario').length >= 2 && worst >= 8, 'a mixed session shows at most one scenario in eight cards (closest two: ' + worst + ' apart)');
  ok(mix.sh.every(x => x && x.length <= 100), 'every exit has a short form of its condition for the answer choices');
  await ctx.close();

  // ---------- phone ----------
  ({ ctx, page } = await open({ width: 390, height: 844 }, { touch: true }));
  const tabs = await page.evaluate(() => ({ n: [...document.querySelectorAll('.tabs a')].filter(a => a.offsetParent !== null).length, w: Math.min(...[...document.querySelectorAll('.tabs a')].map(a => a.getBoundingClientRect().width)), over: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  ok(tabs.n === 7 && tabs.w >= 44 && tabs.over === 0, 'phone: all seven sections are in the tab bar ' + JSON.stringify(tabs));
  const ph = await page.evaluate(async () => {
    const { App, startSession } = window.SCCB; const sleep = ms => new Promise(r => setTimeout(r, ms)); const now = Date.now();
    for (const i of App.items.values()) if (i.type === 'name') App.state.srs[i.id] = { s: 0, q: 0, n: 1, l: 0, d: now - 1000, t: now - 60000, g: 1 };
    startSession({ types: ['name'], minutes: 1, allStages: true }); await sleep(320);
    const vh = innerHeight; const opts = [...document.querySelectorAll('.opt')]; const lastBottom = Math.max(...opts.map(b => b.getBoundingClientRect().bottom));
    const tabsHidden = getComputedStyle(document.querySelector('.tabs')).display === 'none';
    const p = App.session.cur.ref; const wrong = opts.find(b => !b.querySelector('.grow').textContent.startsWith(p.en)); wrong.click(); await sleep(450);
    const marks = document.querySelectorAll('[data-layer="marks"] .mk text').length; const visible = [...document.querySelectorAll('.opt')].filter(b => b.offsetParent !== null).length;
    const next = document.querySelector('[data-next]').getBoundingClientRect().bottom;
    location.hash = '#raid'; await sleep(300);
    const first = document.querySelector('.wrap > .panel'); const grid = document.querySelector('.spawn-grid').getBoundingClientRect();
    return { vh, lastBottom: Math.round(lastBottom), tabsHidden, marks, visible, next: Math.round(next), spawnFirst: !!first.querySelector('.spawn-grid'), gridBottom: Math.round(grid.bottom) };
  });
  ok(ph.tabsHidden && ph.lastBottom <= ph.vh, 'phone: a name card shows every option without scrolling, and the tab bar is out of the way ' + JSON.stringify([ph.lastBottom, ph.vh]));
  ok(ph.marks === 2 && ph.visible === 2 && ph.next <= ph.vh, 'phone: after a wrong name the map shows both places, and the explanation and Next fit on screen ' + JSON.stringify([ph.marks, ph.visible, ph.next]));
  ok(ph.spawnFirst && ph.gridBottom <= ph.vh, 'phone: the spawn picker is the first thing in the raid companion and fits on screen');
  await page.locator('.spawn-grid button').nth(1).tap(); await page.waitForTimeout(900);
  const rb = await page.evaluate(() => { const o = document.getElementById('raid-opening'); const r = o.getBoundingClientRect(); return { top: Math.round(r.top), vh: innerHeight, mission: /mission from/i.test(o.textContent) }; });
  ok(rb.mission && rb.top >= -4 && rb.top < rb.vh / 2, 'phone: tapping a spawn brings the mission for that spawn and its opening to the top ' + JSON.stringify(rb));
  await ctx.close();

  await browser.close();
  console.log(problems.length ? 'V3: ' + problems.length + ' problem(s)\n  ' + problems.join('\n  ') : 'V3: OK');
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('V3 CRASH', e); process.exit(2); });
