// Chinese edition check: open the built page with a Chinese browser locale, visit every view, open what can be opened,
// play a session, and list the English text that is still shown. Also switches to English and back.
//   node app/test/zh.js [outDir] [--shots]
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.tools', 'browsers');
const { chromium } = require(path.join(ROOT, '.tools', 'node_modules', 'playwright-core'));
const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(ROOT, 'app', 'test', 'out-zh');
const SHOTS = process.argv.includes('--shots');
const PAGE = 'file://' + path.join(ROOT, 'app', 'dist', 'standalone.html');
fs.mkdirSync(out, { recursive: true });

// English left on screen: two or more Latin words in a row, in visible text or in a label attribute
const collect = () => {
  const found = [];
  const latin = /[A-Za-z]{3,}(?:[ '-]+[A-Za-z]{2,})+/;
  const seen = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.parentElement; if (!p || /SCRIPT|STYLE/.test(p.tagName) || !seen(p)) continue;
    const t = n.textContent.trim(); if (t && latin.test(t)) found.push(t.slice(0, 160));
  }
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder],[alt]')) {
    if (!seen(el)) continue;
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) { const t = el.getAttribute(a); if (t && latin.test(t)) found.push('@' + a + ': ' + t.slice(0, 160)); }
  }
  return found;
};

async function run(name, viewport) {
  const errors = [], left = {};
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu'] });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: 'dark', locale: 'zh-CN' });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const note = async where => { for (const t of await page.evaluate(collect)) (left[t] = left[t] || new Set()).add(where); };
  const shot = async label => { if (SHOTS) await page.screenshot({ path: path.join(out, name + '-' + label + '.png'), fullPage: false }); };
  const openAll = async () => {
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
    await page.waitForTimeout(150);
  };
  await page.goto(PAGE);
  await page.waitForSelector('.h1', { timeout: 15000 });
  await page.waitForTimeout(700);
  const report = { name, lang: await page.evaluate(() => document.documentElement.lang), views: {} };
  for (const v of ['today', 'atlas', 'train', 'raid', 'stats', 'playbook', 'coach']) {
    await page.evaluate(h => { location.hash = '#' + h; }, v);
    await page.waitForTimeout(500);
    report.views[v] = await page.evaluate(() => ({ h1: (document.querySelector('.h1') || {}).textContent || null,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
    await shot(v); await openAll(); await note(v);
    // every tab or chip row inside the view, one click each
    const tabs = page.locator('#main [role="tab"], #main .tabs-row button, #main .seg button');
    const n = Math.min(await tabs.count(), 14);
    for (let i = 0; i < n; i++) {
      try { await tabs.nth(i).click({ timeout: 800 }); await page.waitForTimeout(250); await openAll(); await note(v + ' tab ' + i); if (i < 3) await shot(v + '-tab' + i); } catch (e) { /* not clickable now */ }
    }
  }
  // atlas: click a few places on the map to open sheets
  await page.evaluate(() => { location.hash = '#atlas'; }); await page.waitForTimeout(500);
  const map = page.locator('.map').first();
  if (await map.count()) {
    const b = await map.boundingBox();
    for (const [fx, fy] of [[0.5, 0.5], [0.35, 0.45], [0.6, 0.4], [0.5, 0.65], [0.7, 0.6]]) {
      await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy); await page.waitForTimeout(250); await openAll(); await note('atlas sheet');
    }
    await shot('atlas-sheet');
  }
  // a session: answer up to 40 drills, noting the text of each
  await page.evaluate(() => window.SCCB.startSession({ minutes: 10, back: 'train', allStages: true }));
  await page.waitForTimeout(400);
  for (let i = 0; i < 40; i++) {
    await note('session'); if (i === 0 || i === 5) await shot('session-' + i);
    if (await page.locator('.sess .h1').count()) break;
    const next = page.locator('[data-next]');
    if (await next.count()) { await next.click(); }
    else if (await page.locator('[data-reveal]').count()) { await page.locator('[data-reveal]').click(); await page.waitForTimeout(100); await note('session'); await page.locator('.opt').nth(2).click(); }
    else if (await page.locator('.opt:not([disabled])').count()) { await page.locator('.opt:not([disabled])').first().click(); }
    else if (await page.locator('.map.pick').count()) { const b = await page.locator('.map.pick').boundingBox(); await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.45); }
    await page.waitForTimeout(160); await note('session');
  }
  await shot('session-end');
  // scenarios only
  await page.evaluate(() => window.SCCB.startSession({ types: ['scenario'], minutes: 5, back: 'train', allStages: true }));
  await page.waitForTimeout(400);
  for (let i = 0; i < 8; i++) {
    await note('scenario'); if (i === 0) await shot('scenario');
    if (await page.locator('.sess .h1').count()) break;
    const next = page.locator('[data-next]');
    if (await next.count()) await next.click(); else if (await page.locator('.opt:not([disabled])').count()) await page.locator('.opt:not([disabled])').first().click();
    await page.waitForTimeout(160);
  }
  // language switch: to English and back
  await page.evaluate(() => { location.hash = '#today'; }); await page.waitForTimeout(300);
  const zhH1 = await page.locator('.h1').first().textContent();
  await page.locator('.lang-btn:visible').first().click();
  await page.waitForSelector('.h1', { timeout: 15000 }); await page.waitForTimeout(500);
  const enH1 = await page.locator('.h1').first().textContent();
  const enLang = await page.evaluate(() => document.documentElement.lang);
  await page.locator('.lang-btn:visible').first().click();
  await page.waitForSelector('.h1', { timeout: 15000 }); await page.waitForTimeout(500);
  report.switch = { zhH1, enH1, enLang, backLang: await page.evaluate(() => document.documentElement.lang), ok: zhH1 !== enH1 && enLang === 'en' };
  report.errors = errors;
  report.left = Object.entries(left).map(([t, w]) => ({ t, where: [...w].slice(0, 3).join(', ') }));
  await browser.close();
  return report;
}

(async () => {
  const reports = [];
  for (const [name, vp] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) reports.push(await run(name, vp));
  fs.writeFileSync(path.join(out, 'zh-report.json'), JSON.stringify(reports, null, 1));
  for (const r of reports) {
    console.log('==', r.name, 'lang', r.lang, 'switch', JSON.stringify(r.switch), 'errors', r.errors.length, 'english left', r.left.length);
    for (const [v, x] of Object.entries(r.views)) console.log('  ', v, JSON.stringify(x));
    for (const e of r.errors.slice(0, 10)) console.log('   !', e);
  }
  const all = new Map(); for (const r of reports) for (const x of r.left) if (!all.has(x.t)) all.set(x.t, x.where);
  console.log('-- English still shown (' + all.size + ')');
  for (const [t, w] of all) console.log('  [' + w + '] ' + t);
  process.exit(reports.some(r => r.errors.length || !r.switch.ok) ? 1 : 0);
})();
