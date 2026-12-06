/* ===== training sessions: queue, drill renderers, summary ===== */
const FAST = { point: 3500, name: 3500 };
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/* Time limits for text cards follow the learner's own reading speed (milliseconds per character, the median over their last right answers),
   so a slower reader who knows the fact is not marked "slow". A known answer is recognised from its first words: 60 characters per choice count. */
const scanLen = texts => texts.flat().filter(Boolean).reduce((n, t) => n + Math.min(60, String(t).length), 0);
const readPace = () => { const a = App.state.settings.rd || []; return clamp(a.length >= 8 ? median(a) : 55, 38, 90); };
const readTime = (q, choices) => clamp(1.3 * (1200 + (String(q || '').length + scanLen(choices || [])) * readPace()) + 800, 4500, 30000);
function notePace(ms, q, choices) { const n = String(q || '').length + scanLen(choices || []); if (n < 40 || !(ms > 1500)) return; const a = (App.state.settings.rd = (App.state.settings.rd || []).concat(clamp((ms - 1200) / n, 20, 150)).slice(-30)); return a; }
/* answering from memory: time to read the question and think, then time to find the answer among the choices */
const thinkTime = q => clamp(1.3 * (1500 + String(q || '').length * readPace()) + 2500, 6000, 20000);
const pickTime = choices => clamp(1.3 * (800 + scanLen(choices) * readPace() * 0.6), 3500, 14000);
const uniq = a => [...new Set(a)];
const kindWord = k => (k === 'spawn' ? T('Spawn point') : k === 'exit' ? T('Exit') : T('Place'));
const deckOrder = d => { const i = DECKS.findIndex(x => x[0] === d); return i < 0 ? 99 : i; };

function sessionPool(opts) {
  let pool = [...App.items.values()];
  if (opts.decks) pool = pool.filter(i => opts.decks.includes(i.deck));
  if (opts.types) pool = pool.filter(i => opts.types.includes(i.type));
  if (opts.ids) pool = pool.filter(i => opts.ids.includes(i.id));
  if (opts.filter) pool = pool.filter(opts.filter);
  return pool;
}
/* The order in which new cards arrive, stage by stage. Places first: the core buildings, then the exits, the spawns, and the rest from the centre outwards;
   three places, then one card from the other decks (exits first, then the rest in turn). "Tap it" cards are not in this line: each is released as soon as its "name it" card has been
   answered right once (see nextNew), so every place is named and then found on the map within minutes. */
const placeRank = i => (i.kind === 'exit' ? 1 : i.kind === 'spawn' ? 2 : i.ref.zone === 'core' ? 0 : 3);
const stageLimit = opts => (opts.allStages ? 9 : App.state.plan.stage + (App.state.settings.nextStage ? 1 : 0));
function orderFresh(pool, opts, ahead) {
  const maxStage = stageLimit(opts);
  const fresh = pool.filter(i => SRS.isNew(i.id) && (ahead ? i.stage === maxStage + 1 : i.stage <= maxStage));
  const out = [];
  for (const st of uniq(fresh.map(i => i.stage)).sort((a, b) => a - b)) {
    const here = fresh.filter(i => i.stage === st);
    const names = here.filter(i => i.type === 'name').map((i, n) => [i, n]).sort((a, b) => placeRank(a[0]) - placeRank(b[0]) || a[1] - b[1]).map(x => x[0]);
    const points = here.filter(i => i.type === 'point').map((i, n) => [i, n]).sort((a, b) => placeRank(a[0]) - placeRank(b[0]) || a[1] - b[1]).map(x => x[0]);
    const decks = new Map(); for (const i of here) { if (i.type === 'name' || i.type === 'point') continue; if (!decks.has(i.deck)) decks.set(i.deck, []); decks.get(i.deck).push(i); }
    /* the exits come first among the other decks (a stage-1 gate asks for them); the rest take turns */
    const others = decks.get('exits') || []; decks.delete('exits');
    const lists = [...decks.entries()].sort((a, b) => deckOrder(a[0]) - deckOrder(b[0])).map(x => x[1]);
    while (lists.some(l => l.length)) for (const l of lists) if (l.length) others.push(l.shift());
    const seq = []; let a = 0, b = 0;
    while (a < names.length || b < others.length) { for (let k = 0; k < 3 && a < names.length; k++) seq.push(names[a++]); if (b < others.length) seq.push(others[b++]); }
    out.push({ st, seq, points });
  }
  /* Older stages first. But a learner who moved on with cards of an older stage still unseen gets one card in four from the stage they chose,
     so the new stage shows up at once instead of hours later. */
  const cur = out.find(x => x.st === App.state.plan.stage), older = out.filter(x => x.st < App.state.plan.stage), flat = [];
  if (cur && older.length && !ahead) {
    const old = older.flatMap(x => x.seq), mine = cur.seq.slice(); let i = 0, j = 0;
    while (i < old.length || j < mine.length) { for (let k = 0; k < 3 && i < old.length; k++) flat.push(old[i++]); if (j < mine.length) flat.push(mine[j++]); }
    for (const x of out) if (x.st > App.state.plan.stage) flat.push(...x.seq);
  } else for (const x of out) flat.push(...x.seq);
  for (const x of out) flat.push(...x.points);
  return flat;
}
function countSession(opts) {
  const now = Date.now(); const pool = sessionPool(opts);
  return { due: pool.filter(i => SRS.isDue(i.id, now)).length, fresh: orderFresh(pool, opts).length, total: pool.length };
}

function startSession(opts = {}) {
  const main = document.getElementById('main'); if (!main) return;
  if (App.cleanup) { try { App.cleanup(); } catch (e) { /* ignore */ } App.cleanup = null; }
  App.inSession = true; document.body.classList.add('in-session');
  const minutes = opts.minutes || App.state.settings.sessionLen || 10;
  const pool = sessionPool(opts);
  const S = { opts, pool, fresh: orderFresh(pool, opts), ahead: orderFresh(pool, opts, true), dueRun: 0, t0: Date.now(), end: Date.now() + minutes * 60000, minutes, newSeen: 0,
    maxNew: opts.maxNew != null ? opts.maxNew : Infinity, results: [], cur: null, mv: null, tick: null, tShow: 0, answered: false, onKey: null, accMs: 0, accN: 0, hinted: false, last: new Map(), counts: false };
  /* New cards are not rationed by a fixed number. They are held back while too many cards are still shaky (seen, but not yet answered right twice):
     a learner who answers well gets new material as fast as they can take it, and one who struggles gets repetition first. */
  App.session = S; /* read by the test and simulation drivers */
  const WORKING = minutes <= 3 ? 5 : 8, PULL_SOON = 30000, WRAP_UP = minutes >= 5 ? 120000 : 30000, LAST_NEW = minutes >= 5 ? 60000 : 45000;
  /* A scenario takes as long as five or six cards. In a mixed session at most one card in eight is a scenario, so the facts keep moving;
     the Decisions block of the day plan and the principle drills are scenario-only and have no such limit. */
  const mixed = pool.some(i => i.type !== 'scenario') && pool.some(i => i.type === 'scenario'); S.sinceScen = 8;
  const scenOk = i => i.type !== 'scenario' || !mixed || S.sinceScen >= 7;
  const inPool = new Set(pool.map(i => i.id));
  const before = Metrics.deck(null).mastered;
  const spent = () => Math.min(Date.now() - S.t0, minutes * 60000 + 180000);
  /* study minutes and answers are written as the session goes, so closing the tab loses nothing */
  const bank = quiet => { const sp = spent(), n = S.results.length; addStudy(sp - S.accMs, n - S.accN, quiet); S.accMs = sp; S.accN = n; };
  clear(main);
  const clock = h('span', { class: 'clock' }, '00:00');
  const prog = h('i');
  const count = h('span', { class: 'small dim mono' }, T('{n} answered', { n: 0 }));
  const body = h('div', { class: 'stack loose' });
  const foot = h('div', { class: 'row' });
  const sess = h('div', { class: 'sess' },
    h('div', { class: 'sess-top' }, clock, h('div', { class: 'bar am grow' }, prog), count, h('button', { class: 'btn sm ghost', type: 'button', onclick: () => finish(true) }, T('End'))),
    h('div', { class: 'eyebrow' }, opts.title ? T(opts.title) : T('Mixed session')), body, foot);
  main.append(sess);
  /* map cards: question, map and answers are three cells; side by side on a wide screen, stacked on a phone. The feedback and the Next button land in the last cell. */
  const duo = () => { const q = h('div', { class: 'duo-q stack tight' }), host = h('div'), rest = h('div', { class: 'duo-rest stack' }); body.append(h('div', { class: 'duo' }, q, host, rest)); S.side = rest; rest.append(foot); return { q, host, rest }; };
  const drawClock = () => { const el = Date.now() - S.t0, all = minutes * 60000; clock.textContent = el >= all ? T('Time is up: last cards') : fmtClock(el) + ' / ' + fmtClock(all); prog.style.setProperty('--v', clamp((100 * el) / all, 0, 100) + '%'); };
  S.tick = setInterval(drawClock, 1000); drawClock();
  S.onKey = e => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (/^[1-9]$/.test(e.key)) { const b = body.querySelectorAll('.opt:not([disabled])')[+e.key - 1]; if (b) { e.preventDefault(); b.click(); } }
    else if (e.key === 'Enter' || e.key === ' ') { const b = foot.querySelector('[data-next]') || body.querySelector('[data-reveal]'); if (b) { e.preventDefault(); b.click(); } }
  };
  document.addEventListener('keydown', S.onKey);
  /* leaving through the menu still counts the minutes and answers of the unfinished session */
  App.cleanup = () => { clearInterval(S.tick); clearInterval(S.waitI); clearTimeout(S.waitT); document.removeEventListener('keydown', S.onKey); if (S.mv) S.mv.destroy(); stopSpeak(); if (!S.done) { S.done = true; bank(); } };

  /* a fact marked wrong during the session is not asked again; one the learner corrected is asked with the learner's answer */
  const off = i => { const f = i.ref && i.ref.id ? App.state.facts[markKey(i.ref)] : null; return !!(f && f.v === 'wrong' && !f.a); };
  const live = i => i !== S.cur && scenOk(i) && !off(i);
  /* shaky: being learned (step 0: first tests, relearning), or missed at its last test, whatever step it dropped to */
  const shakyRec = r => !!r && (r.s <= 0 || r.g === 0);
  const shaky = i => i.type !== 'scenario' && shakyRec(SRS.rec(i.id));
  const nameKnown = i => { const r = App.state.srs['nm:' + i.ref.id]; return !!r && (r.s >= 1 || !!r.q || (r.n > 0 && r.g >= 1)); }; /* named right once, fast or slow */
  function nextNew(list) {
    if (S.newSeen >= S.maxNew) return null; list = list || S.fresh;
    /* a place you have just named is found on the map next */
    const pt = list.find(i => i.type === 'point' && SRS.isNew(i.id) && live(i) && nameKnown(i));
    if (pt) return pt;
    return list.find(i => SRS.isNew(i.id) && live(i) && !(i.type === 'point' && inPool.has('nm:' + i.ref.id) && !nameKnown(i))) || null;
  }
  /* A session is followed by a raid block of an hour or two. A card that enters the break half-learned is mostly forgotten when it returns,
     so a session finishes what it starts: no new cards in its last minute, cards on the ten-minute step are tested before the end once five
     minutes have passed, and when the time is up the cards that are still shaky get their last tests (at most two more minutes; half a minute
     in the short queue drill). When a card needs a few more seconds of gap, the session pauses for it instead of ending. */
  function nextItem() {
    const now = Date.now(); let best = null, bd = Infinity; S.counts = false;
    const left = S.end - now, over = left <= 0, late = left < minutes * 60000 * 0.4, noNew = over || left < LAST_NEW;
    const full = () => pool.filter(shaky).length >= WORKING;
    const fresh = list => { if (noNew) return null; const f = nextNew(list); if (f) { S.newSeen++; S.dueRun = 0; } return f; };
    /* A card of the working set (step 0) or on the ten-minute step (step 1) whose gap is at least half over is asked now, and the answer counts.
       With "soon", a working-set card is taken 30 seconds after its last answer at the latest: used when there is nothing else to do. */
    const pull = (step, soon) => { let b = null, d = Infinity; for (const i of pool) { const r = SRS.rec(i.id); if (!r || i.type === 'scenario' || !(step ? r.s === 1 && r.g !== 0 : shakyRec(r)) || !live(i)) continue; const gap = r.d - r.t; if (now - r.t >= (soon ? Math.min(gap / 2, PULL_SOON) : gap / 2) && r.d < d) { b = i; d = r.d; } } if (b) S.counts = true; return b; };
    if (over) {
      if (left < -WRAP_UP) return null;
      for (const i of pool) { const r = SRS.rec(i.id); if (shaky(i) && r.d <= now && r.d < bd && live(i)) { best = i; bd = r.d; } }
      return best || pull(0, true);
    }
    /* a long run of reviews never shuts new material out: after eight due cards in a row, one new card */
    if (S.dueRun >= 8 && !full()) { const f = fresh(); if (f) return f; }
    /* Due cards go in the order they came due, oldest first. Putting the cards being learned ahead of older reviews was tried in six forms
       (always; step 0 and missed cards only; at most three in a row; after a minute's wait; only cards touched in the last half hour, with
       and without the older half-learned cards put last). In the scheduler simulation every form left fewer cards mastered after two and
       three days at one hour a day: in a ten-minute session the reviews that turn cards into mastered ones lost their turn, and a retest
       that comes a few minutes late teaches more than one that comes at once. The numbers are in SIMULATION.md.
       A card missed in this session still gets its test before the learner leaves: the wrap-up below asks the shaky cards when the time is up. */
    for (const i of pool) { const r = SRS.rec(i.id); if (r && r.d <= now && r.d < bd && live(i)) { best = i; bd = r.d; } }
    if (best) { S.dueRun++; return best; }
    if (late) { const p = pull(0) || pull(1); if (p) return p; }
    if (!full()) { const f = fresh(); if (f) return f; }
    /* nothing due and no room or no time for a new card: the working set comes first, then the ten-minute step */
    const p = pull(0) || pull(1) || pull(0, true); if (p) return p;
    /* idle seconds go to new material of the next stage, never to cards that are not due: repeating those moves nothing */
    if (!full()) { const f = fresh(S.ahead); if (f) return f; }
    /* the one-scenario-in-eight spacing is a preference: when only scenarios are left, they are asked */
    best = null; bd = Infinity;
    for (const i of pool) { const r = SRS.rec(i.id); if (i.type === 'scenario' && r && r.d <= now && i !== S.cur && !off(i) && r.d < bd) { best = i; bd = r.d; } }
    if (best) return best;
    if (!noNew && S.newSeen < S.maxNew) { const f = S.fresh.concat(S.ahead).find(i => i.type === 'scenario' && SRS.isNew(i.id) && i !== S.cur && !off(i)); if (f) { S.newSeen++; return f; } }
    /* every card of the working set was asked seconds ago: one more new card is better than an idle pause, up to four above the limit */
    if (pool.filter(shaky).length < WORKING + 4) { const f = fresh() || fresh(S.ahead); if (f) return f; }
    /* A drill over a hand-picked list (the weak cards on Today) shows every card of the list once, also the ones that are not due.
       That is extra practice: a right answer leaves the schedule alone, a wrong one counts. */
    if (opts.ids) { const todo = i => SRS.rec(i.id) && !S.last.has(i.id) && i !== S.cur && !off(i); const x = pool.find(i => todo(i) && live(i)) || pool.find(todo); /* the one-scenario-in-eight spacing gives way, as it does everywhere when nothing else is left */ if (x) return x; }
    return null;
  }
  /* Nothing to show right now, but shaky cards get their turn in a few seconds: how long to wait for the first of them.
     Null when the wait is not worth it (then the session ends, and the summary says how many cards still need a test).
     Waiting is dead time. It is worth about eight seconds for every card it lets the session finish: 12 s for one card, 16 s for two,
     24 s for three, 30 s for four or more (a learner who has just missed several must not be sent away); half of that once the time is up. */
  function waitFor() {
    const now = Date.now(); let at = Infinity, n = 0;
    /* past the hard stop nothing is asked any more, so nothing is waited for; and a pause is never followed by more than two others */
    if (now >= S.end + WRAP_UP || S.waits >= 3) return null;
    for (const i of pool) {
      const r = SRS.rec(i.id); if (!shaky(i) || off(i) || !isFinite(r.t)) continue;
      const ready = Math.min(r.d, r.t + Math.min((r.d - r.t) / 2, PULL_SOON)); if (ready > S.end + WRAP_UP) continue;
      n++; at = Math.min(at, ready);
    }
    const limit = clamp(8000 * n, 12000, PULL_SOON) / (now >= S.end ? 2 : 1);
    if (at === Infinity || at - now > limit) return null;
    return Math.max(300, at - now + 60);
  }
  function show() {
    if (S.done) return;
    if (S.mv) { S.mv.destroy(); S.mv = null; }
    stopSpeak(); clearInterval(S.waitI); sess.append(foot); S.side = null; clear(body); clear(foot); S.answered = false;
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ } /* every card starts at its question, also after a long one */
    let it = nextItem();
    if (!it) {
      /* a short pause instead of ending with half-learned cards: the next one needs a few more seconds of gap before its test means anything */
      const w = waitFor(); if (w == null) return finish(false);
      S.cur = null; S.waits = (S.waits || 0) + 1; const until = Date.now() + w, note = h('div', { class: 'empty' });
      const tell = () => { note.textContent = T('Next card in {n} s. A card you have just seen needs a short gap before its test.', { n: Math.max(1, Math.ceil((until - Date.now()) / 1000)) }); };
      tell(); body.append(note); clearInterval(S.waitI); S.waitI = setInterval(tell, 500);
      S.waitT = setTimeout(() => { S.waitT = null; show(); }, w); return;
    }
    S.cur = it; S.waits = 0; S.tShow = performance.now(); S.last.set(it.id, Date.now()); const counts = S.counts; S.sinceScen = it.type === 'scenario' ? 0 : S.sinceScen + 1;
    const fresh = () => performance.now() - S.tShow < 250; /* a click this early belongs to the previous card (double click) */
    if (SRS.isNew(it.id) && INTRO[it.type] && !(it.type === 'point' && App.state.srs['nm:' + it.ref.id])) {
      const tag = h('div', { class: 'eyebrow' }, T('New. Read it once: the test follows in a few seconds')); body.append(tag);
      INTRO[it.type](it, body, (host, o) => { S.mv = new MapView(host, o); return S.mv; }, duo, tag);
      S.answered = true;
      foot.append(h('button', { class: 'btn primary', type: 'button', 'data-next': '', onclick: () => { if (fresh()) return; const now = Date.now(); App.state.srs[it.id] = { s: 0, n: 0, l: 0, d: now + FIRST_TEST, t: now, g: 1 }; saveSrs(); show(); } }, T('Got it, test me')), h('span', { class: 'small dim' }, T('Enter or Space')));
      return;
    }
    const ctx = {
      elapsed: () => performance.now() - S.tShow, duo, fresh, S,
      map: (host, o) => { S.mv = new MapView(host, o); return S.mv; },
      answer(g, ms, info = {}) {
        if (S.answered) return; S.answered = true;
        SRS.grade(it.id, g, ms, counts); S.results.push({ it, g, ms }); bank(true);
        count.textContent = T('{n} answered', { n: S.results.length });
        const fast = FAST[it.type];
        const cls = g === 2 ? 'ok' : g === 1 ? 'half' : 'no';
        const head = info.head || (g === 0 ? T('Wrong') : g === 1 && info.slow ? T('Right, but slow') : g === 1 ? T('Partly') : T('Correct'));
        const fb = h('div', { class: 'fb ' + cls, role: 'status' }, h('b', null, ms != null && it.type !== 'scenario' && it.type !== 'flash' ? (info.slow && fast ? T('{head} · {t} s (target {f} s)', { head, t: (ms / 1000).toFixed(1), f: fast / 1000 }) : T('{head} · {t} s', { head, t: (ms / 1000).toFixed(1) })) : head),
          info.text ? h('span', null, info.text) : null, info.node || null);
        /* the "unconfirmed" tag belongs to cards and scenarios, whose own statement is in doubt. A map or exit drill asks for the confirmed part of its record. */
        const loose = (it.type === 'mcq' || it.type === 'flash' || it.type === 'scenario') && unconfirmed(it.ref); if (loose) fb.append(checkRow(it.ref));
        if (S.side) S.side.insertBefore(fb, foot); else body.append(fb);
        const nb = h('button', { class: 'btn primary', type: 'button', 'data-next': '', onclick: show }, T('Next'));
        foot.append(nb, h('span', { class: 'small dim' }, T('Enter or Space')));
        if (g === 2 && !loose && (it.type === 'point' || it.type === 'name')) setTimeout(() => { if (S.cur === it && App.inSession && S.answered && !S.done) show(); }, 750);
        else { try { nb.focus({ preventScroll: true }); } catch (e) { /* ignore */ } requestAnimationFrame(() => { try { foot.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* ignore */ } }); }
      },
      options(list, o = {}) {
        const into = o.into || body; const put = el => { if (foot.parentNode === into) into.insertBefore(el, foot); else into.append(el); };
        /* A card you have already answered right is asked from memory first: say the answer, then show the choices and pick it.
           Picking from a list is recognition; in a raid nobody shows you a list. */
        const rec = SRS.rec(it.id);
        if (o.recall && !o.since && rec && rec.s >= 1) {
          const hold = h('div', { class: 'stack recall' }, h('p', { class: 'muted' }, T('Say the answer to yourself first.')),
            h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', 'data-reveal': '', onclick: () => { if (fresh()) return; const think = ctx.elapsed(); hold.remove(); ctx.options(list, Object.assign({}, o, { since: performance.now(), late: think > (o.think || 9000) })); } }, T('Show the choices')), h('span', { class: 'small dim' }, T('Enter or Space'))));
          put(hold); return;
        }
        const box = h('div', { class: 'opts' + (o.two ? ' two' : '') }); const btns = [];
        list.forEach((op, i) => {
          const b = h('button', { class: 'opt', type: 'button' }, h('kbd', null, i + 1), h('span', { class: 'grow' }, op.node || op.text));
          b.addEventListener('click', () => {
            if (S.answered || fresh()) return; const ms = ctx.elapsed();
            btns.forEach((x, j) => { x.disabled = true; if (list[j].ok) { x.classList.add('ok'); x.firstChild.textContent = '✓'; } });
            if (!op.ok) { b.classList.add('no'); b.firstChild.textContent = '✗'; }
            box.classList.add('done'); if (o.onPick) try { o.onPick(op); } catch (e) { console.warn(e); }
            /* from memory: the pick itself must be quick (you already know what you are looking for), and the thinking must not have taken too long */
            const slow = op.ok && (o.since ? performance.now() - o.since > (o.pick || 6000) || !!o.late : ms > (o.fast || 8000));
            if (op.ok && !o.since && o.paceQ) notePace(ms, o.paceQ, list.map(l => l.text || ''));
            ctx.answer(op.ok ? (slow ? 1 : 2) : 0, ms, { text: o.explain || '', slow });
          });
          btns.push(b); box.append(b);
        });
        put(box);
      },
    };
    S.ctx = ctx; /* read by the test and simulation drivers */
    try { DRILL[it.type](it, body, ctx); }
    catch (e) { console.error(e); body.append(h('div', { class: 'empty' }, T('This card could not be drawn. Skipping.'))); S.answered = true; setTimeout(show, 600); }
  }
  function finish(early) {
    if (S.done) return; S.done = true;
    clearInterval(S.tick); clearInterval(S.waitI); clearTimeout(S.waitT); document.removeEventListener('keydown', S.onKey); if (S.mv) { S.mv.destroy(); S.mv = null; } stopSpeak();
    App.cleanup = null; App.inSession = true;
    const R = S.results; bank(); Sync.flushSoon(500);
    clear(main);
    const right = R.filter(r => r.g === 2).length, half = R.filter(r => r.g === 1).length, wrong = R.filter(r => r.g === 0);
    const lat = median(R.filter(r => (r.it.type === 'point' || r.it.type === 'name') && r.g > 0).map(r => r.ms));
    const gained = Metrics.deck(null).mastered - before;
    const left = countSession(opts);
    const missed = uniq(wrong.map(r => r.it));
    const shakyLeft = pool.filter(i => shaky(i) && !off(i)).length; /* cards this session leaves half-learned */
    const nextDue = () => { let d = Infinity; for (const i of pool) { const r = SRS.rec(i.id); if (r && r.d > Date.now() && r.d < d) d = r.d; } const m = Math.round((d - Date.now()) / 60000); return d === Infinity ? '' : m <= 1 ? T('in about a minute') : m < 90 ? T('in about {n} minutes', { n: m }) : m < 36 * 60 ? T('in about {n} hours', { n: Math.round(m / 60) }) : T('in about {n} days', { n: Math.round(m / 1440) }); };
    main.append(h('div', { class: 'sess' },
      h('div', { class: 'eyebrow' }, early ? T('Session ended') : T('Session complete')),
      h('h1', { class: 'h1' }, R.length ? T('{right} of {n} clean', { right, n: R.length }) : early ? T('Ended before any answer') : S.newSeen ? T('Cards read, none tested yet') : T('Nothing was due')),
      h('div', { class: 'grid g4' },
        h('div', { class: 'stat' }, h('b', null, pct(right + half * 0.5, R.length), h('small', null, '%')), h('span', null, T('Score'))),
        h('div', { class: 'stat' }, h('b', null, lat ? (lat / 1000).toFixed(1) : '–', h('small', null, T('s'))), h('span', null, T('Median map answer'))),
        h('div', { class: 'stat' }, h('b', null, (gained > 0 ? '+' : '') + gained), h('span', null, T('Newly mastered'))),
        h('div', { class: 'stat' }, h('b', null, left.due), h('span', null, T('Due now')))),
      shakyLeft ? h('p', { class: 'lede' }, shakyLeft === 1 ? T('1 card still needs another test. It comes back in your next session.') : T('{n} cards still need another test. They come back in your next session.', { n: shakyLeft }))
        : !early && Date.now() < S.end && !left.due ? h('p', { class: 'lede' }, nextDue() ? T('All caught up: nothing in this set is due right now, the next card comes due {when}. Go and play a raid.', { when: nextDue() }) : T('All caught up: nothing in this set is due right now. Go and play a raid.')) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => startSession(opts) }, left.due || left.fresh ? T('Another round') : T('Run it again')),
        h('button', { class: 'btn', type: 'button', onclick: () => App.go(opts.back || 'train') }, T('Done'))),
      missed.length ? h('div', { class: 'panel' }, h('div', { class: 'h3' }, T('Missed. These come back in the next round.')),
        h('ul', { class: 'prose' }, missed.slice(0, 12).map(i => h('li', null, itemLabel(i, true))))) : null));
    if (opts.onDone) try { opts.onDone(R); } catch (e) { console.warn(e); }
    updateBadges();
  }
  show();
}
/* facts the research could not confirm for the current version are drilled with a visible tag, and one tap after a raid settles them */
const looseTag = o => (unconfirmed(o) && !(factOf(markKey(o)) && factOf(markKey(o)).v === 'ok') ? h('span', { class: 'pill warn' }, T('unconfirmed')) : null);
function checkRow(o) {
  const row = h('div', { class: 'row checkrow' });
  const draw = () => {
    clear(row); const f = factOf(markKey(o));
    row.append(h('span', { class: 'pill ' + (f ? (f.v === 'ok' ? 'good' : 'bad') : 'warn') }, f ? (f.v === 'ok' ? T('You confirmed this in game') : T('Marked wrong: switched off')) : T('Unconfirmed: check it in a raid')));
    if (!f) row.append(h('button', { class: 'btn sm', type: 'button', onclick: () => { markFact(markKey(o), 'ok'); draw(); } }, T('Confirmed in game')),
      h('button', { class: 'btn sm', type: 'button', onclick: () => { markFact(markKey(o), 'wrong'); draw(); } }, T('Wrong in game')));
    else row.append(h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { setMark(App.state.facts, markKey(o), null); saveMain(); buildItems(); draw(); } }, T('Undo')));
  };
  draw(); return row;
}
function itemLabel(i, brief) {
  const r = i.ref;
  if (i.type === 'point' || i.type === 'name') return !brief && r.what ? T(i.type === 'point' ? 'Find on the map: {name}. {what}' : 'Name it: {name}. {what}', { name: nm(r), what: r.what }) : T(i.type === 'point' ? 'Find on the map: {name}' : 'Name it: {name}', { name: nm(r) });
  if (i.type === 'exitcond') return T('{name} needs: {cond}', { name: nm(r), cond: r.short || r.cond });
  if (i.type === 'contact') return T('{name}: first contact is {who}', { name: nm(r), who: refName(r.contacts[0].spawn) });
  if (i.type === 'meet') return T('From {name}: the {who} squad meets you at {where}', { name: nm(r), who: refName(i.c.spawn), where: refName(i.c.where) });
  if (i.type === 'keydoor') return T('{name} opens: {door}', { name: nm(r), door: refName(r.area) || r.door });
  if (i.type === 'scenario') return brief ? r.title : r.title + '. ' + (r.takeaway || '');
  return r.q + ' → ' + r.a;
}

/* ----- speech for audio callouts (tts capability, optional) ----- */
/* onFail runs when this callout could not be spoken (no voice, refused, rate limit) and no later callout has replaced it:
   the card then shows the name in writing, so a silent device never leaves a card that cannot be answered */
let speakSeq = 0;
function speakName(p, onFail) {
  const t = App.caps && App.caps.tts; if (!t || !App.state.settings.audio) return false;
  const zh = App.state.settings.audioLang === 'zh' && p.zh;
  const text = zh ? (p.slang && p.slang[0]) || p.zh : p.en || p.zh;
  const my = ++speakSeq, fail = () => { if (my === speakSeq && onFail) try { onFail(); } catch (e) { /* ignore */ } };
  try { t.speak(text, { language: zh ? 'zh-CN' : 'en', rate: 1.05 }).catch(fail); } catch (e) { fail(); return false; }
  return true;
}
function stopSpeak() { const t = App.caps && App.caps.tts; if (t) try { t.stop().catch(() => {}); } catch (e) { /* ignore */ } }

/* ----- study cards shown once before a new fact is tested ----- */
function introPlace(it, body, map, duo, tag) {
  const p = it.ref; const d = duo();
  d.q.append(tag, h('div', { class: 'q' }, nmNode(p)), h('div', { class: 'q-sub' }, slangOf(p) ? T('{kind} · players say: {slang}', { kind: kindWord(it.kind), slang: slangOf(p) }) : kindWord(it.kind)));
  const mv = map(d.host, { small: true }); mv.mark(p.x, p.y, 'ask');
  if (App.state.settings.audio && App.caps && App.caps.tts) { speakName(p); d.q.append(h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => speakName(p) }, T('Hear the callout again')))); }
  d.rest.insertBefore(h('div', { class: 'cue' }, h('p', null, p.what || p.cond || ''), it.kind === 'exit' && p.cond && p.what ? h('p', { class: 'muted' }, p.cond) : null,
    it.kind === 'spawn' && p.near && p.near.length ? h('p', { class: 'muted' }, T('Near: {list}', { list: p.near.map(refName).join(T(', ')) })) : null), d.rest.firstChild);
}
const INTRO = {
  name: introPlace, point: introPlace,
  exitcond(it, body) { const e = it.ref; body.append(h('div', { class: 'q' }, nmNode(e)), h('div', { class: 'q-sub' }, T('Exit · {type}', { type: e.type ? T(e.type) : '' })), h('div', { class: 'cue' }, h('p', null, e.cond), e.limits ? h('p', { class: 'muted' }, e.limits) : null, e.when ? h('p', { class: 'muted' }, T('Use it when: {when}', { when: e.when })) : null)); },
  contact(it, body) { const sp = it.ref; body.append(h('div', { class: 'q' }, TN('Spawn: {name}', { name: nmNode(sp) })), h('div', { class: 'q-sub' }, T('Who you meet first')),
    h('div', { class: 'cue' }, sp.contacts.map(c => { const v = { who: refName(c.spawn), where: refName(c.where) || c.where, when: c.when }; const line = c.where && c.when ? T('{who} at {where} ({when})', v) : c.where ? T('{who} at {where}', v) : c.when ? T('{who} ({when})', v) : v.who; return h('p', null, c.note ? T('{line}. {note}', { line, note: c.note }) : line); }))); },
  meet(it, body) { const sp = it.ref, c = it.c; body.append(h('div', { class: 'q' }, TN('Spawn: {name}', { name: nmNode(sp) })), h('div', { class: 'q-sub' }, T('Where a neighbour squad meets you')),
    h('div', { class: 'cue' }, h('p', null, h('b', null, T('{who} squad · {where}', { who: refName(c.spawn), where: refName(c.where) }))), h('p', { class: 'muted' }, whenNote(c)))); },
  keydoor(it, body) { const k = it.ref; body.append(h('div', { class: 'q' }, nmNode(k)), h('div', { class: 'q-sub' }, T('Keycard')), h('div', { class: 'cue' }, h('p', null, T('Door: {door}', { door: [refName(k.area), k.door].filter(Boolean).join(T('. ')) })), k.why ? h('p', { class: 'muted' }, k.verdict ? T('Verdict: {v}. {why}', { v: T(k.verdict), why: k.why }) : k.why) : null)); },
};

/* ----- drill renderers ----- */
const DRILL = {
  point(it, body, ctx) {
    const p = it.ref; const audio = App.state.settings.audio && App.caps && App.caps.tts;
    const q = h('div', { class: 'q' }, audio ? T('Listen, then tap the spot') : TN('Tap: {name}', { name: nmNode(p) }));
    const d = ctx.duo(); const host = d.host;
    const written = () => { clear(q); q.append(...TN('Tap: {name}', { name: nmNode(p) })); }; /* the callout could not be spoken */
    d.q.append(q, h('div', { class: 'q-sub row' }, kindWord(it.kind), audio ? h('button', { class: 'btn sm', type: 'button', onclick: () => speakName(p, written) }, T('Play again')) : null));
    const mv = ctx.map(host, { small: true, pick: true, note: ctx.S.hinted ? null : T('Tap the spot. Pinch or scroll to zoom.') }); ctx.S.hinted = true;
    /* keyboard answer (arrows, then Enter) needs the focus on the map; a touch screen does not, and would only show the focus ring */
    if (!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) try { host.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    if (audio && !speakName(p, written)) written();
    let done = false;
    mv.onTap(({ x, y }) => {
      if (done) return false; done = true; const ms = ctx.elapsed(); const ok = hitPlace(p, x, y);
      const other = ok ? null : placeAt(x, y, [...App.kb.areas, ...App.kb.spawns, ...App.kb.extracts], p);
      /* two labels close together go to opposite sides */
      if (!ok) mv.link(x, y, p.x, p.y);
      mv.mark(p.x, p.y, ok ? 'ok' : 'no', nm(p), ok ? null : x >= p.x ? 'l' : 'r', ok ? null : { x, y }); if (!ok) mv.mark(x, y, 'you', other ? nm(other) : '', x >= p.x ? 'r' : 'l', p);
      if (audio) { clear(q); q.append(nmNode(p)); }
      ctx.answer(ok ? (ms <= FAST.point ? 2 : 1) : 0, ms, { text: (other ? T('You tapped {name}.', { name: nm(other) }) + ' ' : '') + (p.what || p.cond || ''), slow: ok && ms > FAST.point });
    });
  },
  name(it, body, ctx) {
    const p = it.ref;
    const d = ctx.duo(); const host = d.host;
    d.q.append(h('div', { class: 'q' }, it.kind === 'spawn' ? T('Which spawn is this?') : it.kind === 'exit' ? T('Which exit is this?') : T('What is this place called?')));
    const mv = ctx.map(host, { small: true, note: T('The ring marks the spot.') });
    mv.mark(p.x, p.y, 'ask');
    const same = [...App.items.values()].filter(i => i.type === 'name' && i.kind === it.kind && i.ref !== p).map(i => i.ref).sort((a, b) => dist2(a, p) - dist2(b, p)).slice(0, 8);
    const opts = shuffle([p, ...pick(same, Math.min(5, same.length))]);
    ctx.options(opts.map(o => ({ node: nmNode(o), ok: o === p, place: o })), { two: true, into: d.rest, fast: FAST.name, explain: [slangOf(p) ? T('Players say: {slang}.', { slang: slangOf(p) }) : '', p.what || p.cond || ''].filter(Boolean).join(' '),
      onPick: op => { if (op.ok) return; const has = typeof op.place.x === 'number', right = has && op.place.x >= p.x; mv.mark(p.x, p.y, 'no', nm(p), right ? 'l' : 'r', has ? op.place : null); if (has) mv.mark(op.place.x, op.place.y, 'you', nm(op.place), right ? 'r' : 'l', p); } });
  },
  exitcond(it, body, ctx) {
    const e = it.ref;
    body.append(h('div', { class: 'q' }, TN('What does this exit need? {name}', { name: nmNode(e) })), h('div', { class: 'q-sub row' }, T('Exit · {type}', { type: e.type ? T(e.type) : '' })));
    const sh = x => x.short || x.cond;
    const wrong = uniq(App.kb.extracts.filter(x => x !== e && x.cond && sh(x) !== sh(e)).map(sh));
    const list = shuffle([{ text: sh(e), ok: true }, ...pick(wrong, 3).map(t => ({ text: t, ok: false }))]);
    const xq = 'What does this exit need? ' + (e.en || '');
    ctx.options(list, { recall: true, think: thinkTime(xq), pick: pickTime(list.map(l => l.text)), fast: readTime(xq, list.map(l => l.text)), paceQ: xq, explain: [e.short ? e.cond : '', e.when ? T('Use it when: {when}', { when: e.when }) : ''].filter(Boolean).join(' ') });
  },
  contact(it, body, ctx) {
    const sp = it.ref; const c = sp.contacts[0]; const target = ref(c.spawn);
    body.append(h('div', { class: 'q' }, TN('You spawn at {name}. Which squad reaches you first?', { name: nmNode(sp) })));
    const others = App.kb.spawns.filter(x => x !== sp && x !== target);
    const list = shuffle([target, ...pick(others, Math.min(4, others.length))]);
    const where = refName(c.where) || c.where || '';
    const cq = 'You spawn at ' + nm(sp) + '. Which squad reaches you first?', cn = list.map(o => nm(o));
    ctx.options(list.map(o => ({ node: nmNode(o), ok: o === target })), { two: true, recall: true, think: thinkTime(cq), pick: pickTime(cn), fast: readTime(cq, cn), explain: T(where && c.when ? 'First contact: {who}, around {where}, {when}. {note}' : where ? 'First contact: {who}, around {where}. {note}' : c.when ? 'First contact: {who}, {when}. {note}' : 'First contact: {who}. {note}', { who: nm(target), where, when: c.when, note: c.note || '' }) });
  },
  meet(it, body, ctx) {
    const sp = it.ref, c = it.c; const place = ref(c.where), who = ref(c.spawn);
    body.append(h('div', { class: 'q' }, TN('You spawn at {name}. Where does the {who} squad meet you?', { name: nmNode(sp), who: nmNode(who) })), h('div', { class: 'q-sub' }, T('Spawns and first contact')));
    /* Wrong choices: the places where this spawn meets its other neighbours, then places next to it, then any other.
       Never offered as wrong, because a careful learner could defend them: the place the other squad's record names for the same meeting,
       the area you spawn at (a squad that shoots you from across the water "meets" you there as well), and a place that lies inside the answer or around it. */
    const back = (who.contacts || []).find(x => x.spawn === sp.id), also = back ? ref(back.where) : null;
    const inBox = (pt, b) => !!(b && Array.isArray(b.bbox) && b.bbox.length === 4 && pt.x >= b.bbox[0] && pt.x <= b.bbox[2] && pt.y >= b.bbox[1] && pt.y <= b.bbox[3]);
    const homes = [ref((sp.near || [])[0]), ...App.kb.areas.filter(a => inBox(sp, a))]; /* the first place listed as near, and every area the spawn point lies in */
    const near = uniq([...(sp.contacts || []).map(x => ref(x.where)), ...(sp.near || []).map(ref), ...shuffle(App.kb.areas)]
      .filter(a => a && a !== place && a !== also && !homes.includes(a) && typeof a.x === 'number' && !inBox(a, place) && !inBox(place, a)));
    const list = shuffle([place, ...near.slice(0, 4)]); const mq = 'You spawn at ' + nm(sp) + '. Where does the ' + nm(who) + ' squad meet you?', mn = list.map(o => nm(o));
    ctx.options(list.map(o => ({ node: nmNode(o), ok: o === place })), { two: true, recall: true, think: thinkTime(mq), pick: pickTime(mn), fast: readTime(mq, mn), explain: whenNote(c) });
  },
  keydoor(it, body, ctx) {
    const k = it.ref; const area = ref(k.area);
    body.append(h('div', { class: 'q' }, TN('Where is the door for {name}?', { name: nmNode(k) })), h('div', { class: 'q-sub row' }, T('Keycard')));
    const others = App.kb.areas.filter(a => a !== area);
    const list = shuffle([area, ...pick(others, Math.min(4, others.length))]);
    const kq = 'Where is the door for ' + nm(k) + '?', kn = list.map(o => nm(o));
    ctx.options(list.map(o => ({ node: nmNode(o), ok: o === area })), { two: true, recall: true, think: thinkTime(kq), pick: pickTime(kn), fast: readTime(kq, kn), explain: [k.door, k.verdict ? T('Verdict: {v}.', { v: T(k.verdict) }) : '', k.why].filter(Boolean).join(' ') });
  },
  mcq(it, body, ctx) {
    const c = it.ref;
    body.append(h('div', { class: 'q' }, c.q), h('div', { class: 'q-sub row' }, DECK_NAME[it.deck] ? T(DECK_NAME[it.deck]) : '', looseTag(c)));
    const list = shuffle([{ text: c.a, ok: true }, ...c.choices.map(t => ({ text: t, ok: false }))]);
    ctx.options(list, { recall: true, think: thinkTime(c.q), pick: pickTime(list.map(l => l.text)), fast: readTime(c.q, list.map(l => l.text)), paceQ: c.q, explain: c.why || '' });
  },
  flash(it, body, ctx) {
    const c = it.ref;
    body.append(h('div', { class: 'q' }, c.q), h('div', { class: 'q-sub row' }, T('{deck} · say the answer out loud, then check', { deck: DECK_NAME[it.deck] ? T(DECK_NAME[it.deck]) : '' }), looseTag(c)));
    const box = h('div', { class: 'stack' });
    const reveal = h('button', { class: 'btn primary', type: 'button', 'data-reveal': '' }, T('Show answer'));
    reveal.addEventListener('click', () => {
      if (ctx.fresh()) return; /* a second Enter meant for the card before */
      const ms = ctx.elapsed(); clear(box);
      box.append(h('div', { class: 'cue' }, h('div', { class: 'h3' }, c.a), c.why ? h('p', { class: 'muted' }, c.why) : null),
        h('div', { class: 'opts two' },
          h('button', { class: 'opt', type: 'button', onclick: () => ctx.answer(0, ms, { head: T('Marked as missed') }) }, h('kbd', null, '1'), h('span', null, T('Missed it'))),
          h('button', { class: 'opt', type: 'button', onclick: () => ctx.answer(1, ms, { head: T('Marked as shaky') }) }, h('kbd', null, '2'), h('span', null, T('Got it, slowly'))),
          h('button', { class: 'opt', type: 'button', onclick: () => ctx.answer(2, ms, { head: T('Marked as known') }) }, h('kbd', null, '3'), h('span', null, T('Knew it at once')))));
    });
    box.append(reveal); body.append(box);
  },
  scenario(it, body, ctx) {
    const sc = it.ref; const su = sc.setup || {};
    const chips = [su.spawn ? T('Spawn: {name}', { name: refName(su.spawn) }) : '', su.at ? T('At: {place}', { place: refName(su.at) }) : '', su.clock ? T('Clock: {clock}', { clock: su.clock }) : ''].filter(Boolean);
    const kit = [su.squad && T(su.squad), su.state].filter(Boolean).join(' · ');
    body.append(h('div', { class: 'q' }, sc.title),
      h('div', { class: 'cue' }, h('div', { class: 'row' }, chips.map(c => h('span', { class: 'pill' }, c)), sc.ai ? h('span', { class: 'pill warn' }, T('AI-written, unchecked')) : null, looseTag(sc)),
        kit ? h('p', { class: 'small muted' }, kit) : null, h('p', null, sc.cue)));
    const grid = h('div', { class: 'scen' }), left = h('div', { class: 'stack' }); body.append(grid);
    const fp = sc.focus || ref(su.at) || ref(su.spawn);
    if (!(fp && typeof fp.x === 'number')) grid.classList.add('nomap');
    else {
      const host = h('div'); grid.append(host);
      const mv = ctx.map(host, { small: true });
      mv.setAreas(App.kb.areas);
      mv.setMarkers('sp', App.kb.spawns.map(x => ({ id: x.id, x: x.x, y: x.y, style: 'spawn', label: su.spawn === x.id ? T('your spawn') : '' })));
      /* the ring is where you stand when you decide, not where you spawned */
      setTimeout(() => { mv.focus(fp.x, fp.y, fp.k || 2.2); if (sc.focus || su.at) mv.mark(fp.x, fp.y, 'ask', T('YOU')); }, 0);
    }
    grid.append(left); left.append(h('div', { class: 'h3' }, sc.ask || T('What do you do?')));
    const list = shuffle(sc.options || []); const box = h('div', { class: 'opts keep' }); const btns = [];
    list.forEach((op, i) => {
      const b = h('button', { class: 'opt', type: 'button' }, h('kbd', null, i + 1), h('span', { class: 'grow' }, op.t));
      b.addEventListener('click', () => {
        if (btns.done || ctx.fresh()) return; btns.done = true;
        let folded = 0;
        btns.forEach((x, j) => {
          x.disabled = true; const o = list[j]; x.classList.add(o.score === 2 ? 'ok' : o.score === 1 ? 'half' : x === b ? 'no' : 'dimmed'); if (o.score === 2) x.firstChild.textContent = '✓'; else if (x === b) x.firstChild.textContent = o.score === 1 ? '~' : '✗';
          /* the reasons for your pick and for the best call show at once; the others open on request, so the reading stays short */
          if (o.why) { const w = h('span', { class: 'why' }, T(o.score === 2 ? 'Best. {why}' : o.score === 1 ? 'Playable. {why}' : 'Bad. {why}', { why: o.why })); if (o.score !== 2 && x !== b) { w.hidden = true; folded++; } x.lastChild.append(w); }
        });
        if (folded) { const more = h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { box.querySelectorAll('.why[hidden]').forEach(w => { w.hidden = false; }); more.remove(); } }, folded === 1 ? T('Why not the other option?') : T('Why not the other options?')); left.append(more); }
        const pr = ref(sc.principle);
        ctx.answer(op.score === 2 ? 2 : op.score === 1 ? 1 : 0, null, { head: op.score === 2 ? T('Best call') : op.score === 1 ? T('Playable, not best') : T('Bad call'),
          node: h('div', { class: 'stack tight' }, pr ? h('span', null, h('span', { class: 'pill am' }, T('Principle')), ' ', pr.name) : null, sc.takeaway ? h('span', null, sc.takeaway) : null) });
      });
      btns.push(b); box.append(b);
    });
    left.append(box);
  },
};

/* ===== Train view ===== */
App.views.train = root => {
  const st = App.state; const all = countSession({});
  const lenChip = m => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(st.settings.sessionLen === m), onclick: () => { st.settings.sessionLen = m; saveMain(); App.render(); } }, m === 2 ? T('2 min (queue time)') : T('{m} min', { m }));
  const toggle = (key, label) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!!st.settings[key]), onclick: () => { st.settings[key] = !st.settings[key]; saveMain(); buildItems(); App.render(); } }, label);
  root.append(
    h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Recall and decisions')), h('h1', { class: 'h1' }, T('Train')),
      h('p', { class: 'lede' }, T('Every card is timed: in a raid a slow answer is a wrong one. A card you have answered right before is asked from memory first. Say the answer, then check it against the choices.'))),
    h('div', { class: 'panel hot' },
      h('div', { class: 'row between' },
        h('div', { class: 'stack tight' }, h('div', { class: 'h2' }, T('{due} due · {fresh} new', { due: all.due, fresh: all.fresh })), h('div', { class: 'chips' }, [2, 10, 20].map(lenChip))),
        h('button', { class: 'btn primary big', type: 'button', onclick: () => startSession({ title: 'Mixed session', back: 'train' }) }, T('Start session'))),
      h('div', { class: 'chips' },
        toggle('nextStage', T('Include next stage')),
        toggle('loose', T('Drill unconfirmed facts too')),
        App.caps && App.caps.tts ? toggle('audio', App.caps.tts.web ? T('Spoken callouts (browser voice)') : T('Spoken callouts')) : null,
        App.caps && App.caps.tts && st.settings.audio ? h('button', { class: 'chip', type: 'button', onclick: () => { st.settings.audioLang = st.settings.audioLang === 'zh' ? 'en' : 'zh'; saveMain(); App.render(); } }, T('Voice: {lang}', { lang: st.settings.audioLang === 'zh' ? '中文' : T('English') })) : null,
        ['both', 'en', 'zh'].map(L => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(nameLang() === L), onclick: () => { st.settings.lang = L; saveMain(); App.render(); } }, L === 'both' ? T('Names: EN + 中文') : L === 'en' ? T('Names: EN') : T('Names: 中文'))))));
  /* decks */
  const rows = DECKS.map(([id, label]) => { const d = Metrics.deck(id); return d.total ? [id, label, d] : null; }).filter(Boolean);
  root.append(h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, T('Decks')), h('span', { class: 'small dim' }, T('Mastered = answered fast again after a gap of six hours or more'))),
    h('div', { class: 'decks' }, rows.map(([id, label, d]) => h('div', { class: 'deck' },
      h('div', { class: 'deck-name' }, T(label), d.due ? h('span', { class: 'badge' }, d.due) : null),
      h('div', { class: 'deck-bar row' }, h('div', { class: 'bar grow' }, h('i', { style: { '--v': pct(d.mastered, d.total) + '%' } })), h('span', { class: 'mono small' }, pct(d.mastered, d.total) + '%')),
      h('div', { class: 'deck-meta mono small muted' }, d.due ? T('{seen}/{total} seen · {due} due', { seen: d.seen, total: d.total, due: d.due }) : T('{seen}/{total} seen', { seen: d.seen, total: d.total })),
      h('button', { class: 'btn sm', type: 'button', 'aria-label': T('Drill {deck}', { deck: T(label) }), onclick: () => startSession({ decks: [id], title: label, back: 'train', allStages: true }) }, T('Drill')))))));
  /* decisions by principle */
  const pr = App.kb.principles.map(p => {
    const ids = [...App.items.values()].filter(i => i.type === 'scenario' && i.ref.principle === p.id).map(i => i.id);
    const hh = App.state.hist.filter(x => ids.includes(x.id)).slice(-12);
    return { p, n: ids.length, acc: hh.length ? Math.round((100 * hh.reduce((a, x) => a + (x.g === 2 ? 1 : x.g === 1 ? 0.5 : 0), 0)) / hh.length) : null, tries: hh.length };
  }).filter(x => x.n);
  if (pr.length) root.append(h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, T('Decisions by principle')), h('span', { class: 'small dim' }, T('Weakest first once you have answers'))),
    h('div', { class: 'card-list' }, pr.sort((a, b) => (a.acc == null ? 101 : a.acc) - (b.acc == null ? 101 : b.acc)).map(x => h('div', { class: 'panel flat' },
      h('div', { class: 'row between' }, h('div', { class: 'h3' }, x.p.name), x.acc == null ? h('span', { class: 'pill' }, T('new')) : h('span', { class: 'pill ' + (x.acc >= 80 ? 'good' : x.acc >= 55 ? 'warn' : 'bad') }, x.acc + '%')),
      h('p', { class: 'small muted' }, x.p.why || ''),
      h('div', { class: 'row between' }, h('span', { class: 'tag' }, T('{n} scenarios', { n: x.n })), h('button', { class: 'btn sm', type: 'button', onclick: () => startSession({ filter: i => i.type === 'scenario' && i.ref.principle === x.p.id, title: x.p.name, back: 'train', allStages: true, minutes: 10 }) }, T('Drill'))))))));
  /* range drills */
  if (App.kb.range.length) root.append(h('div', { class: 'panel' }, h('div', { class: 'head' }, h('div', { class: 'h2' }, T('Firing-range drills')), h('span', { class: 'small dim' }, T('Record one number per drill so progress is visible'))),
    h('div', { class: 'stack' }, App.kb.range.map(rangeCard))));
};
function rangeCard(d) {
  const logs = App.state.bench[d.id] || []; const vals = logs.map(x => x.v);
  const best = vals.length ? (d.better === 'lower' ? Math.min(...vals) : Math.max(...vals)) : null;
  const inp = h('input', { type: 'number', step: 'any', id: 'rd-' + d.id, placeholder: d.metric || T('score'), 'aria-label': T('Result for {name}', { name: d.name }) });
  const save = () => { const v = parseFloat(inp.value); if (isNaN(v)) return toast(T('Type a number first')); (App.state.bench[d.id] = App.state.bench[d.id] || []).push({ t: Date.now(), v }); App.ui.rangeOpen = d.id; saveMain(); toast(T('Saved')); App.render(); };
  return h('details', { class: 'acc', open: App.ui.rangeOpen === d.id || null, ontoggle: e => { if (e.target.open) App.ui.rangeOpen = d.id; else if (App.ui.rangeOpen === d.id) App.ui.rangeOpen = null; } }, h('summary', null, h('span', null, d.name, ' ', h('span', { class: 'tag' }, T('{m} min', { m: d.minutes || 5 }))), h('span', { class: 'mono small muted' }, best == null ? T('no result yet') : T('best {v} {unit}', { v: best, unit: d.unit ? T(d.unit) : '' }))),
    h('div', null, h('p', { class: 'muted' }, d.goal), h('ol', { class: 'prose' }, (d.how || []).map(x => h('li', null, x))),
      h('dl', { class: 'kv' }, h('dt', null, T('Record')), h('dd', null, d.metric || ''), h('dt', null, T('Pass mark')), h('dd', null, d.pass || ''), h('dt', null, T('Last five')), h('dd', { class: 'mono' }, vals.slice(-5).join(' · ') || '–')),
      h('div', { class: 'row' }, h('div', { style: { width: '160px' } }, inp), h('button', { class: 'btn', type: 'button', onclick: save }, T('Save result')))));
}
