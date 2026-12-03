/* Scheduler simulation: drives the built app with a fake clock and a scripted learner (learner.js, written by the 2026-12-03 audit).
   Usage: node app/test/sim/sim.js <fast|average|struggling> <A|B> <maxDays> <seed> <out.json> [page]
   A = the recall minutes of the day plans, B = twice as many. PLAN2=1 uses the day plans with the extra recall blocks (the current ones).
   Then: node app/test/sim/analyse.js <out.json>. The learner model is an assumption: compare builds with it, do not read its days as promises. */
const path = require('path'); const fs = require('fs'); const ROOT = path.resolve(__dirname, '..', '..', '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.tools', 'browsers');
const { chromium } = require(path.join(ROOT, '.tools', 'node_modules', 'playwright-core'));
const [profile = 'average', sched = 'A', maxDays = '10', seed = '1', out = 'out.json', pagePath = path.join(ROOT, 'app', 'dist', 'standalone.html')] = process.argv.slice(2);
const MUL = sched === 'B' ? 2 : 1;
/* minutes after 09:00, length, kind (s = mixed session, d = scenarios only): the same day plans the audit used */
const DAY = {
  1: [[0, 20, 's'], [125, 10, 's'], [225, 10, 's'], [375, 10, 's'], [750, 10, 's']],
  2: [[0, 15, 's'], [15, 15, 'd'], [750, 10, 's']],
  3: [[50, 15, 'd'], [750, 10, 's']],
  4: [[0, 10, 's'], [10, 20, 'd'], [750, 10, 's']],
  5: [[0, 20, 's'], [750, 10, 's']],
};
const PLAN2 = process.env.PLAN2 === '1'; /* the revised day plans: two more 10-minute recall blocks in stages 2 and 3 */
if (PLAN2) { DAY[2] = [[0, 15, 's'], [15, 15, 'd'], [160, 10, 's'], [300, 10, 's'], [750, 10, 's']]; DAY[3] = [[0, 10, 's'], [50, 15, 'd'], [200, 10, 's'], [750, 10, 's']]; }
const T0 = new Date('2026-12-07T09:00:00').getTime();
const LEARN = fs.readFileSync(path.join(__dirname, 'learner.js'), 'utf8');

(async () => {
  const kill = setTimeout(() => { console.error('global timeout'); process.exit(2); }, 50 * 60000);
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu'] });
  const res = { profile, sched, seed: +seed, sessions: [], events: [], milestones: {}, daily: [] };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => { res.events.push({ err: String(e) }); console.log('PAGEERROR', String(e)); });
    await page.clock.install({ time: T0 - 60000 });
    await page.addInitScript(LEARN);
    await page.goto('file://' + pagePath); await page.waitForSelector('.h1');
    /* Paused clock: time moves only with fastForward and runFor, so a run is repeatable. An unpaused fake clock also follows real time and can step
       back after a manual advance; the app's 250 ms double-click guard then swallows a click (three sessions in ten earlier runs were cut short by that). */
    await page.clock.pauseAt(new Date(T0 - 30000));
    await page.evaluate(([p, s]) => {
      const A = SCCB.App; A.state.settings.lang = 'en';
      window.__L = LEARNER.makeLearner(p, s); window.__log = [];
      const txt = el => (el ? el.textContent.length : 0);
      const cur = () => { const S = A.session; return S && !S.done && A.inSession && document.querySelector('#main .sess-top') ? S : null; };
      window.__obs = () => {
        const S = cur(); if (!S) return { done: true };
        if (!S.cur) return { wait: true };   /* the session is pausing for a card that needs a short gap */
        const it = S.cur; const btn = [...document.querySelectorAll('#main button')].find(b => b.textContent === 'Got it, test me');
        const r = it.ref || {};
        const q = txt(document.querySelector('#main .q')) + txt(document.querySelector('#main .cue'));
        const reveal = it.type !== 'flash' ? document.querySelector('#main [data-reveal]') : null;
        let optTexts = [...document.querySelectorAll('#main .opt span.grow')].map(e => e.textContent);
        if (reveal) optTexts = it.type === 'mcq' ? [r.a, ...(r.choices || [])] : it.type === 'exitcond' ? A.kb.extracts.map(x => x.short || x.cond) : ['xxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxx'];
        const opt = optTexts.reduce((a, t) => a + t.length, 0), optScan = optTexts.reduce((a, t) => a + Math.min(60, t.length), 0);
        const why = it.type === 'scenario' ? (r.options || []).reduce((a, o) => a + (o.why || '').length, 0) + (r.takeaway || '').length : (r.why || r.what || '').length;
        const tx = { q, opt, optScan, all: q + opt + (btn ? txt(document.querySelector('#main .sess')) : 0), why };
        if (btn) { window.__plan = { study: true, it }; return { study: true, ms: __L.studyMs(it, tx), id: it.id }; }
        const plan = __L.test(it, Date.now(), tx); plan.it = it; plan.tx = tx; plan.recall = !!reveal; window.__plan = plan;
        if (reveal) {
          /* from memory: read the question and recall, then find the answer among the choices */
          const P = __L.P; const f = plan.lat / (1200 + (tx.q + 0.75 * tx.optScan) * P.mpc);  /* the learner's own slow-down factor for this answer */
          plan.think = (1200 + tx.q * P.mpc + 900) * f; plan.pick = (700 + 0.45 * tx.optScan * P.mpc) * f * (plan.memOK ? 1 : 1.6);
          return { study: false, ms: plan.think, id: it.id, reveal: true };
        }
        return { study: false, ms: plan.lat, id: it.id };
      };
      window.__reveal = () => { const b = document.querySelector('#main [data-reveal]'); if (b) b.click(); return window.__plan.pick; };
      window.__act = () => {
        const S = A.session; const pl = window.__plan; const it = pl.it; const now = Date.now();
        if (pl.study) { [...document.querySelectorAll('#main button')].find(b => b.textContent === 'Got it, test me').click(); __L.study(it, now);
          __log.push({ t: now, id: it.id, ty: it.type, k: 'study', st: it.stage }); return { fb: 0 }; }
        const rec = SCCB.SRS.rec(it.id); const kind = !rec ? 'new' : rec.d <= now ? 'due' : S.counts ? 'pulled' : 'early';
        const s0 = rec ? rec.s : null;
        const opts = [...document.querySelectorAll('#main .opt')];
        const label = b => (b.querySelector('span.grow') ? b.querySelector('span.grow').firstChild.textContent : b.textContent);
        let ok = null; const r = it.ref;
        if (it.type === 'point') { const g = pl.correct ? (pl.lat <= 3500 ? 2 : 1) : 0; S.ctx.answer(g, pl.lat, { slow: pl.correct && pl.lat > 3500 }); }
        else if (it.type === 'flash') { document.querySelector('#main [data-reveal]').click(); const b = [...document.querySelectorAll('#main .opt')]; b[pl.correct ? (pl.lat <= 4000 ? 2 : 1) : 0].click(); }
        else if (it.type === 'scenario') {
          const want = pl.score; const byScore = opts.filter(b => { const o = (r.options || []).find(o => label(b) === o.t); return o && o.score === want; });
          const b = byScore[0] || opts.find(b => { const o = (r.options || []).find(o => label(b) === o.t); return o && o.score === 1; }) || opts[0]; b.click();
        } else {
          let target = null;
          if (it.type === 'mcq') target = r.a; else if (it.type === 'exitcond') target = r.short || r.cond; else if (it.type === 'name') target = r.en || r.zh;
          else if (it.type === 'contact') { const t = A.byId.get(r.contacts[0].spawn); target = t.en || t.zh; } else if (it.type === 'keydoor') { const t = A.byId.get(r.area); target = t.en || t.zh; }
          else if (it.type === 'meet') { const t = A.byId.get(it.c.where); target = t.en || t.zh; }
          const right = opts.filter(b => label(b) === target); const wrong = opts.filter(b => label(b) !== target);
          ok = right.length === 1;
          (pl.correct ? right[0] || opts[0] : wrong[Math.floor(__L.rnd() * wrong.length)]).click();
        }
        const after = SCCB.SRS.rec(it.id);
        __L.after(it, now, pl);
        __log.push({ t: now, id: it.id, ty: it.type, k: kind, st: it.stage, s0, s1: after ? after.s : null, g: after ? after.g : null, lat: Math.round(pl.lat), mem: pl.memOK, md: pl.memDriven, rc: pl.recall ? 1 : 0, match: ok });
        return { fb: __L.feedbackMs(it, pl, pl.tx) };
      };
      window.__next = () => { const S = A.session; if (S && !S.done && S.cur === window.__plan.it && S.answered) { const b = document.querySelector('#main [data-next]'); if (b) b.click(); } };
    }, [profile, +seed]);

    const gate = () => page.evaluate(() => { const M = SCCB.Metrics, A = SCCB.App; const all = [...A.items.values()]; const nonScen = all.filter(i => i.type !== 'scenario');
      return { stage: A.state.plan.stage, map: M.auto('map_mastery'), exits: M.auto('exit_mastery'), stageM: M.auto('stage_mastery'), cards: M.auto('card_mastery'), scen: M.scenarioAcc(), scenN: M.scenarioCount(),
        allM: Math.round(100 * nonScen.filter(i => SCCB.SRS.mastered(i.id)).length / nonScen.length), seen: Object.keys(A.state.srs).length, now: Date.now() }; });
    let studyMin = 0; const ms = res.milestones;
    for (let day = 0; day < +maxDays; day++) {
      const stage = await page.evaluate(() => SCCB.App.state.plan.stage);
      for (const [off, len, kind] of DAY[stage]) {
        const at = T0 + day * 864e5 + off * 60000; const now = await page.evaluate(() => Date.now());
        if (at > now) await page.clock.fastForward(at - now);
        const minutes = len * MUL; const curStage = await page.evaluate(() => SCCB.App.state.plan.stage);
        const info = await page.evaluate(([m, k]) => { const o = { minutes: m, title: 'sim', back: 'today' }; if (k === 'd') { o.types = ['scenario']; o.allStages = false; }
          SCCB.startSession(o); const S = SCCB.App.session; return { fresh: S ? S.fresh.length : 0, t0: Date.now() }; }, [minutes, kind]);
        let n = 0;
        for (;;) {
          const o = await page.evaluate(() => __obs()); if (o.done) break;
          if (o.wait) { await page.clock.runFor(1000); continue; }
          await page.clock.runFor(Math.max(260, Math.round(o.ms)));
          if (o.reveal) { const pick = await page.evaluate(() => __reveal()); await page.clock.runFor(Math.max(260, Math.round(pick))); }
          const a = await page.evaluate(() => { try { return __act(); } catch (e) { const pl = window.__plan || {}; return { err: String(e), type: pl.it && pl.it.type, id: pl.it && pl.it.id, study: !!pl.study, recall: !!pl.recall, opts: document.querySelectorAll('#main .opt').length, sinceShown: Math.round(performance.now() - ((SCCB.App.session || {}).tShow || 0)), /* negative or tiny after seconds of thinking = the test clock stepped back (a fake-clock race), not the app */ reveal: !!document.querySelector('#main [data-reveal]'), text: (document.querySelector('#main') || {}).innerText.slice(0, 260) }; } });
          if (a.err) { console.log('ACT-ERROR', JSON.stringify(a)); res.events.push(a); await page.evaluate(() => { const b = [...document.querySelectorAll('#main button')].find(x => x.textContent === 'End'); if (b) b.click(); }); break; }
          if (a.fb) await page.clock.runFor(Math.round(a.fb));
          await page.evaluate(() => __next()); n++;
          if (n > 2500) { res.events.push({ err: 'runaway session' }); console.log('RUNAWAY'); break; }
        }
        const end = await page.evaluate(() => { const S = SCCB.App.session; const A = SCCB.App; const all = [...A.items.values()];
          return { t: Date.now(), newSeen: S ? S.newSeen : 0, results: S ? S.results.length : 0, unseenAll: all.filter(i => !A.state.srs[i.id]).length, unseenOpen: all.filter(i => !A.state.srs[i.id] && i.stage <= A.state.plan.stage).length, title: (document.querySelector('#main .h1') || {}).textContent }; });
        await page.evaluate(() => { location.hash = '#today'; SCCB.App.go('today'); });
        const used = (end.t - info.t0) / 60000; studyMin += used;
        res.sessions.push({ day, off, kind, stage: curStage, minutes, used: Math.round(used * 10) / 10, presented: n, answered: end.results, newSeen: end.newSeen, freshAtStart: info.fresh, unseenOpen: end.unseenOpen, unseenAll: end.unseenAll, title: end.title });
        const g = await gate(); g.studyMin = Math.round(studyMin); g.day = day;
        res.daily.push(g);
        const mark = (k, c) => { if (c && !ms[k]) ms[k] = { day, studyMin: Math.round(studyMin), wallH: Math.round((g.now - T0) / 36e5 * 10) / 10 }; };
        mark('map90', g.map >= 90); mark('exit90', g.exits >= 90);
        if (g.stage === 1 && g.map >= 90 && g.exits >= 90) { mark('stage1cards', true); await page.evaluate(() => { SCCB.App.state.plan.stage = 2; }); }
        else if (g.stage === 2 && g.stageM >= 85) { mark('stage2cards', true); await page.evaluate(() => { SCCB.App.state.plan.stage = 3; }); }
        else if (g.stage === 3 && g.stageM >= 85) { mark('stage3cards', true); await page.evaluate(() => { SCCB.App.state.plan.stage = 4; }); }
        if (g.stage === 2) mark('stage2scen70', g.scen >= 70 && g.scenN >= 20);
        if (g.stage >= 4) mark('all85', g.allM >= 85);
      }
      const last = res.daily[res.daily.length - 1];
      console.log(profile, sched, 'day', day, JSON.stringify({ stage: last.stage, map: last.map, exits: last.exits, stageM: last.stageM, scen: last.scen, scenN: last.scenN, seen: last.seen, studyMin: last.studyMin }), JSON.stringify(ms));
      fs.writeFileSync(out, JSON.stringify(Object.assign(res, { log: await page.evaluate(() => __log) })));
      if (ms.stage3cards && ms.all85) break;
    }
  } finally { await browser.close(); clearTimeout(kill); }
})().catch(e => { console.error(e); process.exit(1); });
