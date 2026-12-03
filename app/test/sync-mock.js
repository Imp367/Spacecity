// Capability test with a fake window.claude: account sync (db + user), coach (sample), speech (tts), backup (downloads).
//   node app/test/sync-mock.js
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.tools', 'browsers');
const { chromium } = require(path.join(ROOT, '.tools', 'node_modules', 'playwright-core'));
const PAGE = 'file://' + path.join(ROOT, 'app', 'dist', 'standalone.html');

// Runs in the page before its own script. `seed` = documents already "in the cloud".
function fakeClaude(seed) {
  const docs = new Map(Object.entries(seed || {}));
  window.__docs = docs; window.__calls = { set: 0, speak: [], ask: [], saved: [] };
  const segs = p => p.split('/').filter(Boolean);
  const snap = p => ({ id: segs(p).pop(), exists: docs.has(p), data: () => (docs.has(p) ? JSON.parse(JSON.stringify(docs.get(p))) : undefined), metadata: { fromCache: false, hasPendingWrites: false } });
  const docRef = p => { if (segs(p).length % 2) throw new TypeError('doc path needs an even number of segments: ' + p);
    return { id: segs(p).pop(), path: p, get: async () => snap(p), set: async d => { if (!d || typeof d !== 'object' || Array.isArray(d)) throw { code: 'invalid_argument' }; window.__calls.set++; docs.set(p, JSON.parse(JSON.stringify(d))); },
      update: async d => { if (!docs.has(p)) throw { code: 'invalid_argument' }; docs.set(p, Object.assign(docs.get(p), d)); }, delete: async () => { docs.delete(p); }, collection: c => colRef(p + '/' + c) }; };
  const colRef = p => { if (segs(p).length % 2 === 0) throw new TypeError('collection path needs an odd number of segments: ' + p);
    const q = { path: p, where: () => q, orderBy: () => q, limit: () => q, doc: id => docRef(p + '/' + (id || 'auto' + Math.random().toString(36).slice(2))),
      get: async () => { const list = [...docs.keys()].filter(k => k.startsWith(p + '/') && segs(k).length === segs(p).length + 1).sort().map(snap); return { docs: list, size: list.length, empty: !list.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } }; } };
    return q; };
  const ask = async (input, o) => { window.__calls.ask.push(String(typeof input === 'string' ? input : JSON.stringify(input)).length); const text = '1) You looted before resetting. 2) Reset after every fight. 3) Drill it. 4) Next raid, move first.'; if (o && o.onText) o.onText({ text, delta: text }); return { text, truncated: false }; };
  ask.json = async () => [{ title: 'Mock scenario', setup: { spawn: 'sp-1', at: null, clock: '5:00', squad: 'you plus client', state: 'fine' }, cue: 'You hear steps.', ask: 'What do you do?', options: [{ t: 'Hold', score: 2, why: 'a' }, { t: 'Push', score: 0, why: 'b' }, { t: 'Leave', score: 1, why: 'c' }], principle: 'p-dev', takeaway: 'Hold angles.' },
    { title: 'Broken one', cue: 'x', options: [{ t: 'only one', score: 2 }] }];
  ask.limits = async () => ({ maxPromptBytes: 262144 });
  const caps = { db: { doc: docRef, collection: colRef }, user: { id: async () => 'u_test', isOwner: async () => true, canEdit: async () => true, can: async () => true },
    sample: ask, tts: { speak: async (t, o) => { window.__calls.speak.push([t, o && o.language]); }, stop: async () => {} }, downloads: { save: async r => { window.__calls.saved.push(r.filename + ':' + String(r.data).length); return { status: 'saved' }; } } };
  window.claude = { use: async n => caps[n] || null };
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu'] });
  const problems = []; const ok = (c, msg) => { console.log((c ? '  ok   ' : '  FAIL ') + msg); if (!c) problems.push(msg); };
  // ---- device A: fresh, creates data, must push it ----
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } }); let page = await ctx.newPage();
  page.on('pageerror', e => problems.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await page.addInitScript(fakeClaude, {});
  await page.goto(PAGE); await page.waitForSelector('.h1'); await page.waitForTimeout(600);
  ok((await page.locator('.rail .sync').getAttribute('data-s')) === 'cloud', 'device A shows "synced" after start');
  await page.evaluate(() => window.SCCB.startSession({ types: ['mcq', 'exitcond'], minutes: 1, allStages: true })); await page.waitForTimeout(300);
  for (let i = 0; i < 6; i++) { if (await page.locator('[data-next]').count()) await page.locator('[data-next]').click(); else if (await page.locator('.opt:not([disabled])').count()) await page.locator('.opt:not([disabled])').first().click(); await page.waitForTimeout(120); }
  await page.evaluate(() => { location.hash = '#raid'; }); await page.waitForTimeout(300);
  await page.locator('.tabsbar button').nth(1).click(); await page.waitForTimeout(200);
  await page.locator('.chips .chip').first().click(); await page.waitForTimeout(150);
  await page.locator('.chip', { hasText: 'Extracted' }).click(); await page.waitForTimeout(150);
  await page.locator('#rf-haul').fill('900000'); await page.locator('button', { hasText: 'Save raid' }).click();
  await page.evaluate(() => { location.hash = '#train'; }); await page.waitForTimeout(300);
  await page.locator('.chip', { hasText: 'Names: EN' }).first().click();
  await page.waitForTimeout(8500); // sync debounce (srs waits 6 s)
  const docsA = await page.evaluate(() => Object.fromEntries(window.__docs));
  const keys = Object.keys(docsA).sort(); console.log('  cloud docs:', keys.join(', '));
  ok(keys.includes('data/users/u_test/main'), 'main document written'); ok(keys.includes('data/users/u_test/srs'), 'srs document written');
  ok(keys.some(k => k.startsWith('data/users/u_test/main/raids/')), 'raid document written under main/raids');
  ok(Object.keys((docsA['data/users/u_test/srs'] || {}).items || {}).length >= 2, 'srs document holds the answered cards');
  ok((await page.locator('.rail .sync').getAttribute('data-s')) === 'cloud', 'device A back to "synced" after writing');
  // coach, speech, backup
  await page.evaluate(() => { location.hash = '#coach'; }); await page.waitForTimeout(400);
  ok(await page.locator('button', { hasText: 'Debrief this raid' }).count() === 1, 'coach shows the debrief form when Claude is available');
  await page.locator('button', { hasText: 'Debrief this raid' }).click(); await page.waitForTimeout(300);
  ok(/Reset after every fight/.test(await page.locator('.coach-out').textContent()), 'coach answer is shown');
  await page.locator('.tabsbar button', { hasText: 'New scenarios' }).click(); await page.waitForTimeout(200);
  await page.locator('button', { hasText: 'Write 4 scenarios' }).click(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => window.SCCB.App.state.ai.scen.length) === 1, 'one valid AI scenario kept, the malformed one dropped');
  // the place names count as already studied, so the "tap it" drill starts without a study card
  await page.evaluate(() => { const A = window.SCCB.App, now = Date.now(); for (const i of A.items.values()) if (i.type === 'name') A.state.srs[i.id] = { s: 0, n: 1, l: 0, d: now + 3600e3, t: now, g: 2 };
    A.state.settings.audio = true; window.SCCB.startSession({ types: ['point'], minutes: 1, allStages: true }); }); await page.waitForTimeout(400);
  ok(await page.evaluate(() => window.__calls.speak.length) >= 1, 'spoken callout requested in audio mode');
  ok(/Listen/.test(await page.locator('.q').textContent()), 'audio mode hides the written name');
  await page.evaluate(() => { location.hash = '#stats'; }); await page.waitForTimeout(400);
  await page.locator('button', { hasText: 'Make a backup' }).click(); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__calls.saved.length) === 1, 'backup offered through the downloads capability');
  const prompts = await page.evaluate(() => window.__calls.ask); console.log('  coach prompt sizes (chars):', prompts.join(', '));
  await ctx.close();
  // ---- device B: empty browser, same account: must pull everything ----
  ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } }); page = await ctx.newPage();
  page.on('pageerror', e => problems.push('pageerror B: ' + e.message));
  await page.addInitScript(fakeClaude, docsA);
  await page.goto(PAGE); await page.waitForSelector('.h1'); await page.waitForTimeout(900);
  const stB = await page.evaluate(() => ({ raids: window.SCCB.App.state.raids.length, srs: Object.keys(window.SCCB.App.state.srs).length, sets: window.__calls.set }));
  ok(stB.raids === 1, 'device B pulled the raid (' + stB.raids + ')'); ok(stB.srs >= 2, 'device B pulled the card history (' + stB.srs + ')'); ok(stB.sets === 0, 'device B wrote nothing back when nothing changed (' + stB.sets + ' writes)');
  await ctx.close();
  // ---- device C: was already open when device A uploaded. Its next save must merge, not overwrite ----
  ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } }); page = await ctx.newPage();
  page.on('pageerror', e => problems.push('pageerror C: ' + e.message));
  await page.addInitScript(fakeClaude, {});
  await page.goto(PAGE); await page.waitForSelector('.h1'); await page.waitForTimeout(700);
  await page.evaluate(remote => { for (const k in remote) window.__docs.set(k, remote[k]); }, Object.assign({}, docsA, {
    'data/users/u_test/main': Object.assign({}, docsA['data/users/u_test/main'], { bench: { 'rd-x': [{ t: 5, v: 12 }] }, timings: { 'sp-a>a-b': [{ t: 6, v: 44 }] },
      plan: Object.assign({}, docsA['data/users/u_test/main'].plan, { gates: { 'g-x': { v: true, t: 7 } }, done: { 'ms-x': 3 }, days: { '2026-12-01': { blocks: {}, by: { devA: [12, 80] }, min: 12, ans: 80 } } }) }),
    'data/users/u_test/srs': Object.assign({}, docsA['data/users/u_test/srs'], { hist: (docsA['data/users/u_test/srs'].hist || []).concat([{ id: 'sn:s-other-device', g: 2, t: 9 }]) }) }));
  await page.evaluate(() => { location.hash = '#train'; }); await page.waitForTimeout(300);
  await page.locator('.chip', { hasText: '20 min' }).first().click();                       // a device-only setting: saves main
  await page.evaluate(() => window.SCCB.startSession({ types: ['mcq'], minutes: 1, allStages: true })); await page.waitForTimeout(300);
  for (let i = 0; i < 4; i++) { if (await page.locator('[data-next]').count()) await page.locator('[data-next]').click(); else if (await page.locator('.opt:not([disabled])').count()) await page.locator('.opt:not([disabled])').first().click(); await page.waitForTimeout(120); }
  await page.waitForTimeout(9500);
  const c = await page.evaluate(() => ({ main: window.__docs.get('data/users/u_test/main'), srs: window.__docs.get('data/users/u_test/srs'), st: window.SCCB.App.state }));
  ok(c.main && c.main.bench && c.main.bench['rd-x'] && c.main.bench['rd-x'].length === 1, 'device C kept the range result another device had uploaded');
  ok(c.main && c.main.timings && (c.main.timings['sp-a>a-b'] || []).length === 1, 'device C kept the other device\'s run timing');
  ok(c.main && c.main.plan.gates['g-x'] && c.main.plan.gates['g-x'].v === true && Object.values(c.main.plan.done['ms-x'] || {}).reduce((a, b) => a + b, 0) === 3, 'device C kept gate ticks and mission counts');
  ok(c.main && c.main.plan.days['2026-12-01'] && c.main.plan.days['2026-12-01'].min === 12, 'device C kept the other device\'s study minutes');
  ok(c.main && c.main.settings && c.main.settings.sessionLen === undefined, 'device-only settings are not uploaded');
  ok(c.st.bench['rd-x'] && c.st.settings.sessionLen === 20, 'device C now holds the merged state and its own session length');
  ok(c.srs && (c.srs.hist || []).some(x => x.id === 'sn:s-other-device') && Object.keys(c.srs.items || {}).length >= Object.keys(docsA['data/users/u_test/srs'].items || {}).length + 1, 'card history from both devices is in the account copy');
  await ctx.close(); await browser.close();
  console.log(problems.length ? 'CAPS: ' + problems.length + ' problem(s)\n  ' + problems.join('\n  ') : 'CAPS: OK');
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('CAPS CRASH', e); process.exit(2); });
