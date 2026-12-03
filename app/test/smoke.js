// Smoke test: open the built page in headless Chromium, visit every view, play a short session, log a raid.
//   node app/test/smoke.js [outDir] [--shots]
// Uses the browser in ../.tools (PLAYWRIGHT_BROWSERS_PATH is set here).
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.tools', 'browsers');
const { chromium } = require(path.join(ROOT, '.tools', 'node_modules', 'playwright-core'));
const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(ROOT, 'app', 'test', 'out');
const SHOTS = process.argv.includes('--shots');
const PAGE = 'file://' + path.join(ROOT, 'app', 'dist', 'standalone.html');
fs.mkdirSync(out, { recursive: true });

async function answerOne(page) {
  // returns the drill kind answered, or null when the session is over
  await page.waitForTimeout(120);
  if (await page.locator('.sess .h1').count()) return null; // summary screen
  const next = page.locator('[data-next]');
  if (await next.count()) { await next.click(); return 'next'; }
  if (await page.locator('[data-reveal]').count()) { await page.locator('[data-reveal]').click(); await page.locator('.opt').nth(2).click(); return 'flash'; }
  if (await page.locator('.opt:not([disabled])').count()) { await page.locator('.opt:not([disabled])').first().click(); return 'options'; }
  if (await page.locator('.map.pick').count()) { const b = await page.locator('.map.pick').boundingBox(); await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.45); return 'point'; }
  return 'wait';
}

async function run(name, viewport) {
  const errors = [];
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu'] });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: 'dark' });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const shot = async label => { if (SHOTS) await page.screenshot({ path: path.join(out, name + '-' + label + '.png'), fullPage: false }); };
  await page.goto(PAGE);
  await page.waitForSelector('.h1', { timeout: 15000 });
  await page.waitForTimeout(700);
  const report = { name, views: {}, kinds: {} };
  for (const v of ['today', 'atlas', 'train', 'raid', 'stats', 'playbook', 'coach']) {
    await page.evaluate(h => { location.hash = '#' + h; }, v);
    await page.waitForTimeout(450);
    report.views[v] = await page.evaluate(() => ({ h1: (document.querySelector('.h1') || {}).textContent || null, failed: !!document.querySelector('.empty') && /failed to draw/.test(document.querySelector('.empty').textContent),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
    await shot(v);
  }
  // playbook tabs
  await page.evaluate(() => { location.hash = '#playbook'; }); await page.waitForTimeout(300);
  const tabs = await page.locator('.tabsbar button').count();
  const wide = await page.locator('.tabsbar.many').isVisible(); /* phones get a section picker instead of the tab row */
  const ids = await page.locator('#pb-tab option').evaluateAll(os => os.map(o => o.value));
  if (ids.length !== tabs) errors.push('playbook: ' + tabs + ' tabs but ' + ids.length + ' entries in the section picker');
  for (let i = 0; i < tabs; i++) {
    if (wide) await page.locator('.tabsbar button').nth(i).click(); else await page.selectOption('#pb-tab', ids[i]);
    await page.waitForTimeout(120); if (await page.locator('.empty').filter({ hasText: 'failed to draw' }).count()) errors.push('playbook tab ' + i + ' failed');
    const cur = await page.evaluate(() => window.SCCB.App.ui.pbTab); if (cur !== ids[i]) errors.push('playbook section ' + ids[i] + ' did not open (' + cur + ')');
  }
  // atlas: click a place chip, toggle layers
  await page.evaluate(() => { location.hash = '#atlas'; }); await page.waitForTimeout(400);
  const chips = page.locator('.layers .chip'); const nChips = await chips.count();
  for (let i = 0; i < nChips; i++) await chips.nth(i).click();
  await page.locator('.sheet .chip').first().click(); await page.waitForTimeout(300);
  report.atlasDetail = await page.locator('.sheet .h2').first().textContent();
  await shot('atlas-detail');
  // session
  await page.evaluate(() => { location.hash = '#train'; }); await page.waitForTimeout(300);
  await page.locator('button', { hasText: 'Start session' }).click();
  for (let i = 0; i < 70; i++) { const k = await answerOne(page); if (k === null) break; report.kinds[k] = (report.kinds[k] || 0) + 1; if (i === 3) await shot('session-a'); if (i === 9) await shot('session-b'); }
  await shot('session-end');
  // point drills and scenarios, started directly
  for (const [label, opts] of [['point', { types: ['point'], minutes: 1, allStages: true }], ['scenario', { types: ['scenario'], minutes: 1, allStages: true }], ['name', { types: ['name'], minutes: 1, allStages: true, ids: null }]]) {
    await page.evaluate(o => { if (!o.ids) delete o.ids; window.SCCB.startSession(o); }, opts); await page.waitForTimeout(500);
    await shot('drill-' + label);
    for (let i = 0; i < 6; i++) { const k = await answerOne(page); if (k === null) break; report.kinds[label + ':' + k] = (report.kinds[label + ':' + k] || 0) + 1; if (i === 0) { await page.waitForTimeout(250); await shot('drill-' + label + '-fb'); } }
  }
  await page.evaluate(() => { location.hash = '#today'; }); await page.waitForTimeout(300);
  // raid: pick spawn, then log a death
  await page.evaluate(() => { location.hash = '#raid'; }); await page.waitForTimeout(300);
  await page.locator('.spawn-grid button').first().click(); await page.waitForTimeout(400);
  await shot('raid-brief');
  await page.locator('.tabsbar button').nth(1).click(); await page.waitForTimeout(250);
  await page.locator('.chip', { hasText: 'Died' }).click(); await page.waitForTimeout(250);
  await page.locator('.chip', { hasText: 'Third-partied' }).click(); await page.waitForTimeout(250);
  const mb = await page.locator('.map.pick').boundingBox(); await page.mouse.click(mb.x + mb.width / 2, mb.y + mb.height / 2);
  await page.locator('#rf-minute').fill('12'); await page.locator('#rf-cost').fill('400000'); await page.locator('#rf-note').fill('Reset before looting.');
  await shot('raid-log');
  await page.locator('button', { hasText: 'Save raid' }).click(); await page.waitForTimeout(400);
  report.saved = await page.locator('.panel.hot .h2').first().textContent().catch(() => null);
  // log an extraction too
  await page.locator('.chip', { hasText: 'Extracted' }).click(); await page.waitForTimeout(200);
  await page.locator('.chips .chip').filter({ hasText: /Exfil|Helicopter|Bag|Rocket/ }).first().click().catch(() => {});
  await page.locator('#rf-haul').fill('1500000');
  await page.locator('button', { hasText: 'Save raid' }).click(); await page.waitForTimeout(400);
  await page.evaluate(() => { location.hash = '#stats'; }); await page.waitForTimeout(500);
  report.statsRaids = await page.locator('.stat b').first().textContent();
  await shot('stats-filled');
  await page.evaluate(() => { location.hash = '#today'; }); await page.waitForTimeout(400);
  await shot('today-after');
  report.errors = errors;
  await browser.close();
  return report;
}

(async () => {
  const reports = [];
  reports.push(await run('desktop', { width: 1366, height: 860 }));
  reports.push(await run('phone', { width: 400, height: 820 }));
  let bad = 0;
  for (const r of reports) {
    console.log('== ' + r.name);
    for (const [v, x] of Object.entries(r.views)) { const flag = x.failed || !x.h1 || x.overflowX > 1; if (flag) bad++; console.log('  ' + v.padEnd(9), JSON.stringify(x), flag ? '  <-- CHECK' : ''); }
    console.log('  atlas detail:', r.atlasDetail, '| drills answered:', JSON.stringify(r.kinds), '| saved:', r.saved, '| raids on stats:', r.statsRaids);
    if (r.errors.length) { bad += r.errors.length; console.log('  ERRORS:\n    ' + r.errors.slice(0, 15).join('\n    ')); }
  }
  console.log(bad ? 'SMOKE: ' + bad + ' problem(s)' : 'SMOKE: OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('SMOKE CRASH', e); process.exit(2); });
