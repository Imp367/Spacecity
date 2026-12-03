/* Scripted learner model. Shared by the browser driver (injected into the page) and the Node re-implementation.
   Memory: exponential forgetting R = exp(-gap / S), S in minutes.
   - study card or answer feedback after a miss: S = max(S, S0 * diff)
   - successful retrieval: S *= 1 + G * sqrt(1 - R)      (harder successful retrieval = bigger gain; massed repeats gain little)
   - failed retrieval: S = max(0.6 * S0 * diff, 0.3 * S), then feedback re-encodes
   P(answer from memory) = pmax * R. If memory fails, a guess can still be right (option drills only).
   Latency (correct, from memory) = base(type, text) * (1 + 0.6 * (1 - R)) * exp(sigma * N(0,1)) * profile.lat
   Guessed right answers take 1.8x longer (they read every option).
   Scenarios: P(best) = max(judgement, pmax * R_answer_memory); judgement grows 0.004 per distinct scenario met, cap 0.85.
*/
(function (root) {
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const PROFILES = {
    fast: { S0: 60, G: 12, pmax: 0.98, lat: 0.8, mpc: 40, judg: 0.55, sScen: 120 },
    average: { S0: 30, G: 8, pmax: 0.96, lat: 1.0, mpc: 55, judg: 0.40, sScen: 60 },
    struggling: { S0: 12, G: 5, pmax: 0.92, lat: 1.3, mpc: 70, judg: 0.28, sScen: 25 },
  };
  const GUESS = { mcq: 0.3, exitcond: 0.3, name: 0.2, contact: 0.25, keydoor: 0.25, point: 0.03, flash: 0 };
  function makeLearner(name, seed, over) {
    const P = Object.assign({}, PROFILES[name], over || {}); const rnd = mulberry32(seed);
    const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const M = new Map(); const scenMet = new Set();
    const mem = id => { let m = M.get(id); if (!m) { m = { S: 0, t: 0, n: 0, diff: Math.exp(0.5 * gauss()) }; M.set(id, m); } return m; };
    const Rof = (m, now) => (m.S > 0 ? Math.exp(-(now - m.t) / 60000 / m.S) : 0);
    /* base latency in ms for a known answer */
    function base(type, tx) {
      if (type === 'point') return 1800;
      if (type === 'name') return 2300;
      if (type === 'flash') return 2500;
      if (type === 'contact' || type === 'keydoor') return 1200 + tx.q * P.mpc + 5 * 350;
      return 1200 + (tx.q + 0.75 * (tx.optScan != null ? tx.optScan : tx.opt)) * P.mpc; /* mcq, exitcond: read the question, then the first 60 characters of ~3 of the 4 options (a known answer is recognised from its start) */
    }
    return {
      P, M,
      studyMs(it, tx) { return it.type === 'name' || it.type === 'point' ? 6000 : 3000 + tx.all * P.mpc; },
      study(it, now) { const m = mem(it.id); m.S = Math.max(m.S, P.S0 * m.diff); m.t = now; m.n++; },
      /* decide an answer at show time; returns plan */
      test(it, now, tx) {
        const m = mem(it.id);
        if (it.type === 'scenario') {
          const j = Math.min(0.85, P.judg + 0.004 * scenMet.size);
          const r = m.S > 0 ? Math.exp(-(now - m.t) / 60000 / m.S) : 0; const pm = P.pmax * r;
          const pBest = Math.max(j, pm); const memDriven = pm > j;
          const best = rnd() < pBest; const score = best ? 2 : rnd() < 0.6 ? 1 : 0;
          const lat = (4000 + tx.all * P.mpc) * (memDriven ? 0.5 : 1) * Math.exp(0.25 * gauss());
          return { scen: true, score, lat, memDriven, R: r, j };
        }
        const r = Rof(m, now); const memOK = rnd() < P.pmax * r;
        const correct = memOK || rnd() < (GUESS[it.type] || 0);
        let lat = base(it.type, tx) * (1 + 0.6 * (1 - r)) * Math.exp(0.3 * gauss()) * P.lat;
        if (!memOK) lat *= 1.8;
        return { memOK, correct, lat, R: r };
      },
      /* apply the memory effect of the test and its feedback */
      after(it, now, plan) {
        const m = mem(it.id); m.n++;
        if (it.type === 'scenario') {
          scenMet.add(it.id);
          if (m.S > 0) { const r = plan.R; m.S *= 1 + P.G * Math.sqrt(1 - r); } else m.S = P.sScen * m.diff;
          m.t = now; return;
        }
        if (plan.memOK) { m.S *= Math.max(1.05, 1 + P.G * Math.sqrt(1 - plan.R)); }
        else m.S = m.S > 0 ? Math.max(0.6 * P.S0 * m.diff, 0.3 * m.S) : P.S0 * m.diff;
        m.t = now;
      },
      feedbackMs(it, plan, tx) {
        if (it.type === 'scenario') return 6000 + tx.why * P.mpc; /* reads the reason under every option */
        if (plan.correct) return it.type === 'point' || it.type === 'name' ? 900 : 1500;
        return 3000 + tx.why * P.mpc * 0.6;
      },
      rnd,
    };
  }
  root.LEARNER = { makeLearner, PROFILES, GUESS, mulberry32 };
})(typeof window !== 'undefined' ? window : module.exports);
