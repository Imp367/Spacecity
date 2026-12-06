/* ===== capabilities (ask Claude, speech, downloads) and the Coach view ===== */
/* On a plain web page (GitHub Pages, the one-file copy) there is no Claude voice. The browser's own voice reads the callouts instead, where the
   browser has one. Same two calls as the Claude capability: speak(text, { language, rate }) and stop(), both returning a promise. */
function webVoice() {
  const ss = window.speechSynthesis; if (!ss || typeof window.SpeechSynthesisUtterance !== 'function') return null;
  return {
    web: true,
    speak(text, o = {}) {
      return new Promise((res, rej) => {
        try {
          if (ss.speaking || ss.pending) ss.cancel();
          const u = new window.SpeechSynthesisUtterance(String(text)); u.lang = !o.language || o.language === 'en' ? 'en-US' : o.language; if (o.rate) u.rate = o.rate;
          let heard = false; u.onstart = () => { heard = true; };
          u.onend = () => { heard = true; res(); }; u.onerror = () => rej(new Error('speech failed')); ss.speak(u);
          setTimeout(() => { if (!heard) rej(new Error('no voice answered')); }, 5000); /* some browsers accept the call and stay silent */
        } catch (e) { rej(e); }
      });
    },
    stop() { try { ss.cancel(); } catch (e) { /* ignore */ } return Promise.resolve(); },
  };
}
async function initCaps() {
  if (!window.claude || typeof window.claude.use !== 'function') {
    /* offered only once the browser reports at least one voice: many Linux and some Android browsers have the speech API and no voice behind it */
    const v = webVoice(); if (!v) return;
    const ready = () => { try { if (!App.caps.tts && window.speechSynthesis.getVoices().length) { App.caps.tts = v; App.rerender(true); } } catch (e) { /* ignore */ } };
    ready(); try { window.speechSynthesis.addEventListener('voiceschanged', ready); } catch (e) { /* ignore */ }
    return;
  }
  const get = async n => { try { return await window.claude.use(n); } catch (e) { return null; } };
  const [ask, tts, dl] = await Promise.all([get('sample'), get('tts'), get('downloads')]);
  App.caps.ask = ask; App.caps.tts = tts; App.caps.dl = dl;
  if (ask || tts || dl) App.rerender(true);
}
function kbDigest() {
  const kb = App.kb, L = [];
  L.push('MAP NOTES: Delta Force, Space City, tier ' + (kb.meta.tier || 'Classified') + ', facts as of ' + (kb.meta.asOf || '?') + '.');
  for (const f of kb.meta.facts || []) L.push('- ' + f.k + ': ' + f.v);
  L.push('PLACES (id | names | zone | loot/pvp | what | fights | links):');
  for (const a of kb.areas) L.push(`- ${a.id} | ${a.en} / ${a.zh || ''} ${slangOf(a)} | ${a.zone || ''} | ${a.value || '?'}/${a.heat || '?'} | ${a.what || ''} | ${a.fight || ''} | ${(a.links || []).join(',')}`);
  L.push('SPAWNS (id | names | near | first contacts | opening with a client):');
  for (const x of kb.spawns) L.push(`- ${x.id} | ${x.en} / ${x.zh || ''} ${slangOf(x)} | ${(x.near || []).join(',')} | ${(x.contacts || []).map(c => c.spawn + ' at ' + c.where + ' ' + (c.when || '')).join('; ')} | ${(x.openings || {}).carry || ''}`);
  L.push('EXITS (id | names | type | condition | limits | campers):');
  for (const e of kb.extracts) L.push(`- ${e.id} | ${e.en} / ${e.zh || ''} | ${e.type || ''} | ${e.cond || ''} | ${e.limits || ''} | ${e.camp || ''}`);
  L.push('THREATS:'); for (const t of kb.threats) L.push(`- ${t.id} | ${t.en} / ${t.zh || ''} | ${t.kind || ''} | ${t.what || ''} | ${t.how || ''}`);
  L.push('EVENTS:'); for (const t of kb.events) L.push(`- ${t.en} / ${t.zh || ''} | ${t.what || ''} | risk: ${t.risk || ''}`);
  L.push('PRINCIPLES (id | rule | how):'); for (const p of kb.principles) L.push(`- ${p.id} | ${p.name} | ${p.how || ''}`);
  return L.join('\n').slice(0, 150000);
}
function historyDigest() {
  const R = Metrics.raids(); if (!R.length) return 'No raids logged yet.';
  const L = ['Raids logged: ' + R.length + '. Extraction rate last 20: ' + Metrics.extractRate(20) + '%. Stage: ' + App.state.plan.stage + '.'];
  const c = deathCauses(40); if (c.length) L.push('Death causes, last 40 raids: ' + c.map(([k, n]) => (CAUSE_NAME[k] || k) + ' x' + n).join('; ') + '.');
  L.push('Last raids:'); for (const r of R.slice(-8)) L.push('- ' + raidLine(r));
  return L.join('\n');
}
function raidLine(r) {
  return [dayKey(r.t), 'spawn ' + (r.spawn || '?'), SQUAD_NAME[r.squad] || '', r.result === 'out' ? 'extracted via ' + (r.exit || '?') : r.result === 'dead' ? 'died: ' + (CAUSE_NAME[r.cause] || '?') + (r.killer ? ', killed by ' + r.killer : '') + (r.at ? ', at map position ' + r.at.join(',') + nearestArea(r.at) : '') : 'ran out of time',
    r.minute != null ? 'minute ' + r.minute : '', r.haul != null ? 'value out ' + r.haul : '', r.cost != null ? 'kit ' + r.cost : '', r.note ? 'note: ' + r.note : ''].filter(Boolean).join(' | ');
}
function nearestArea(at) { let best = null, bd = 9; for (const a of App.kb.areas) { if (typeof a.x !== 'number') continue; const d = Math.hypot(a.x - at[0], a.y - at[1]); if (d < bd) { bd = d; best = a; } } return best ? ' (nearest place: ' + best.id + ')' : ''; }
const COACH_RULES = 'You are a coach for the extraction shooter Delta Force, map Space City, tier Classified. The player is training hard to become a paid carry who escorts weaker clients. Use ONLY the map notes below for map facts. If the notes do not cover something, say so plainly and do not invent names, places or numbers. Be direct and specific. Plain text only, no Markdown, no headings.';
/* Chinese interface: the coach answers in Chinese. Added at the end of each prompt, where a long prompt's last instruction is followed best. */
const COACH_ZH = ZH ? '\n\nLANGUAGE\nWrite your whole answer in Simplified Chinese, the way Chinese Delta Force (三角洲行动) players talk. Name every place, spawn, exit and enemy by its official Chinese name, the name after the slash in the notes; never translate a name yourself. Where a length is given in words, allow about 1.5 Chinese characters per word.' : '';
const COACH_ZH_JSON = ZH ? '\n\nLANGUAGE\nWrite every human-readable text value (title, setup.squad, setup.state, cue, ask, each option\'s t and why, takeaway) in Simplified Chinese, naming places by their official Chinese names, the name after the slash in the notes. Keep the JSON structure and keys exactly as specified and in English, keep spawn, at and principle as ids from the notes (or null), clock as digits like 6:30, and score as the number 0, 1 or 2.' : '';
const coachCopy = code => ({ not_granted: T('Claude access was not allowed for this page, so the coach is off.'), rate_limited: T('Claude is busy or your usage limit is reached. Try again later.'), prompt_too_large: T('The request was too long.'), cancelled: '' }[code] || T('The coach could not answer just now. Try again.'));

App.views.coach = root => {
  const st = App.state; const ask = App.caps.ask; const mode = App.ui.coachMode || 'debrief'; const R = Metrics.raids();
  root.append(h('div', { class: 'stack tight' }, h('div', { class: 'eyebrow' }, T('Feedback')), h('h1', { class: 'h1' }, T('Coach')),
    h('p', { class: 'lede' }, App.caps && App.caps.ask ? T('A second opinion on a raid, grounded in the notes of this app. It runs on your Claude account and asks before the first use.') : T('A second opinion on a raid, grounded in the notes of this app.'))));
  if (!ask) {
    root.append(h('div', { class: 'panel' }, h('div', { class: 'h2' }, T('The coach is not available in this view')),
      h('p', { class: 'muted' }, T('It works when this page is opened inside Claude with your account. Until then, debrief yourself with these five questions after a death:')),
      h('ol', { class: 'prose' },
        h('li', null, T('What did I know about enemy positions 30 seconds before the fight, and what could I have known?')),
        h('li', null, T('Which decision put me there: the route, the timing, or staying too long?')),
        h('li', null, T('Did I choose this fight, or did it choose me?')),
        h('li', null, T('Which rule from the Playbook did I break?')),
        h('li', null, T('What exactly will I do differently from this spawn next time?')))));
    return;
  }
  const tabBtn = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(mode === id), onclick: () => { App.ui.coachMode = id; App.render(); } }, label);
  root.append(h('div', { class: 'tabsbar', role: 'tablist' }, tabBtn('debrief', T('Debrief a raid')), tabBtn('ask', T('Ask a question')), tabBtn('gen', T('New scenarios'))));
  const out = h('div', { class: 'coach-out' }); const note = h('div', { class: 'small muted', role: 'status' });
  let ctl = null;
  const run = async (prompt, btn) => {
    if (ctl) ctl.abort(); ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    btn.disabled = true; out.textContent = T('Thinking…'); note.textContent = '';
    try {
      const res = await ask(prompt, { cache: false, signal: ctl ? ctl.signal : undefined, onText: ({ text }) => { out.textContent = text; } });
      out.textContent = res.text; if (res.truncated) note.textContent = T('The answer was cut short.');
    } catch (e) { out.textContent = (e && e.text) || ''; note.textContent = coachCopy(e && e.code); }
    btn.disabled = false;
  };
  if (mode === 'debrief') {
    if (!R.length) { root.append(h('div', { class: 'empty' }, T('Log a raid first, then debrief it here.'))); return; }
    const pickId = App.ui.coachRaid && R.find(r => r.id === App.ui.coachRaid) ? App.ui.coachRaid : R[R.length - 1].id;
    const sel = h('select', { id: 'coach-raid', 'aria-label': T('Raid to debrief') }, R.slice(-30).reverse().map(r => h('option', { value: r.id, selected: r.id === pickId || null }, dayKey(r.t) + ' · ' + (refName(r.spawn) || '?') + ' · ' + (r.result === 'out' ? T('extracted') : r.result === 'dead' ? T('died: {cause}', { cause: T(CAUSE_NAME[r.cause] || '') }) : T('out of time')))));
    const story = h('textarea', { id: 'coach-story', placeholder: T('Optional: tell it what happened in your own words. Where you went, what you heard, where the shots came from.'), 'aria-label': T('What happened') });
    const btn = h('button', { class: 'btn primary', type: 'button' }, T('Debrief this raid'));
    btn.addEventListener('click', () => { const r = R.find(x => x.id === sel.value); if (!r) return;
      run(COACH_RULES + ' Keep it under 230 words, in four numbered points: 1) what most likely went wrong, naming the first mistake and not the last bullet; 2) the rule to apply next time; 3) one drill for the next ten minutes; 4) one concrete thing to try in the next raid.\n\n' + kbDigest() + '\n\nPLAYER HISTORY\n' + historyDigest() + '\n\nRAID TO DEBRIEF\n' + raidLine(r) + '\n\nPLAYER ACCOUNT\n' + (story.value.trim().slice(0, 3000) || '(none given)') + COACH_ZH, btn); });
    root.append(h('div', { class: 'panel' }, h('label', { class: 'f' }, T('Raid'), sel), h('label', { class: 'f' }, T('Your account'), story), h('div', { class: 'row' }, btn), out, note));
  } else if (mode === 'ask') {
    const qa = h('textarea', { id: 'coach-q', placeholder: T('For example: I spawn at the west gate with a client who cannot aim. Which way into the core and which exit?'), 'aria-label': T('Your question') });
    const btn = h('button', { class: 'btn primary', type: 'button' }, T('Ask'));
    btn.addEventListener('click', () => { const t = qa.value.trim(); if (!t) return toast(T('Type a question first'));
      run(COACH_RULES + ' Answer in under 220 words. Name places exactly as in the notes.\n\n' + kbDigest() + '\n\nPLAYER HISTORY\n' + historyDigest() + '\n\nQUESTION\n' + t.slice(0, 3000) + COACH_ZH, btn); });
    root.append(h('div', { class: 'panel' }, h('label', { class: 'f' }, T('Question'), qa), h('div', { class: 'row' }, btn), out, note));
  } else {
    const top = deathCauses(40)[0];
    const sel = h('select', { id: 'coach-topic', 'aria-label': T('Topic') }, top ? h('option', { value: 'cause:' + top[0] }, T('My most common death: {cause}', { cause: T(CAUSE_NAME[top[0]] || top[0]) })) : null,
      App.kb.principles.map(p => h('option', { value: 'p:' + p.id }, T('Principle: {name}', { name: p.name }))), App.kb.spawns.map(x => h('option', { value: 'sp:' + x.id }, T('Spawn: {name}', { name: nm(x) }))));
    const btn = h('button', { class: 'btn primary', type: 'button' }, T('Write 4 scenarios'));
    btn.addEventListener('click', async () => {
      const v = sel.value; const topic = v.startsWith('cause:') ? 'situations where a player dies because: ' + (CAUSE_NAME[v.slice(6)] || v.slice(6)) : v.startsWith('p:') ? 'the principle ' + v.slice(2) : 'raids that start at spawn ' + v.slice(3);
      btn.disabled = true; note.textContent = T('Writing scenarios…');
      try {
        const arr = await ask.json(COACH_RULES + ' Write 4 new decision scenarios about ' + topic + '. Each must be a concrete moment in a raid with a clearly best action. Reply with only a JSON array of objects shaped exactly like this example: [{"title":"short title","setup":{"spawn":"a spawn id from the notes or null","at":"a place id from the notes or null","clock":"6:30","squad":"you plus one client","state":"armour damaged, bag half full"},"cue":"two to four sentences on what the player sees and hears","ask":"What do you do?","options":[{"t":"an action","score":2,"why":"reason"},{"t":"an action","score":1,"why":"reason"},{"t":"an action","score":0,"why":"reason"}],"principle":"a principle id from the notes","takeaway":"one-sentence rule"}]. Use three or four options, exactly one with score 2.\n\n' + kbDigest() + COACH_ZH_JSON, { cache: false });
        const good = (Array.isArray(arr) ? arr : []).filter(x => x && typeof x.title === 'string' && typeof x.cue === 'string' && Array.isArray(x.options) && x.options.length >= 3 && x.options.length <= 4 && x.options.filter(o => o && o.score === 2).length === 1 && x.options.every(o => o && typeof o.t === 'string'));
        const now = Date.now();
        good.forEach((x, i) => st.ai.scen.push({ id: 's-ai-' + now.toString(36) + i, ai: true, t: now, stage: 1, title: String(x.title).slice(0, 120), setup: { spawn: ref(x.setup && x.setup.spawn) ? x.setup.spawn : null, at: ref(x.setup && x.setup.at) ? x.setup.at : null, clock: String((x.setup && x.setup.clock) || '').slice(0, 20), squad: String((x.setup && x.setup.squad) || '').slice(0, 80), state: String((x.setup && x.setup.state) || '').slice(0, 120) },
          cue: String(x.cue).slice(0, 900), ask: String(x.ask || T('What do you do?')).slice(0, 120), options: x.options.map(o => ({ t: String(o.t).slice(0, 300), score: o.score === 2 ? 2 : o.score === 1 ? 1 : 0, why: String(o.why || '').slice(0, 300) })), principle: ref(x.principle) ? x.principle : null, takeaway: String(x.takeaway || '').slice(0, 240) }));
        if (st.ai.scen.length > 60) st.ai.scen.splice(0, st.ai.scen.length - 60);
        saveMain(); buildItems(); note.textContent = good.length ? T('{n} scenarios added to your Decisions deck. They are marked as AI-written and unchecked.', { n: good.length }) : T('No usable scenarios came back. Try again.'); if (good.length) App.rerender();
      } catch (e) { note.textContent = coachCopy(e && e.code); }
      btn.disabled = false;
    });
    root.append(h('div', { class: 'panel' }, h('p', { class: 'muted' }, T('When you have answered the built-in scenarios so often that you remember them, have fresh ones written on the topic you are weakest at.')),
      h('label', { class: 'f' }, T('Topic'), sel), h('div', { class: 'row' }, btn, st.ai.scen.length ? h('button', { class: 'btn', type: 'button', onclick: () => startSession({ filter: i => i.type === 'scenario' && i.ref.ai, title: T('AI-written scenarios'), back: 'coach', allStages: true }) }, T('Drill the {n} AI-written ones', { n: st.ai.scen.length })) : null,
        st.ai.scen.length ? h('button', { class: 'btn ghost', type: 'button', onclick: () => { st.ai.cut = Date.now(); st.ai.scen = []; saveMain(); buildItems(); App.render(); } }, T('Remove them')) : null), note));
  }
  return () => { if (ctl) ctl.abort(); };
};
