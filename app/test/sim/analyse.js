const fs = require('fs'); const r = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
console.log('milestones', JSON.stringify(r.milestones), 'events', JSON.stringify(r.events).slice(0, 300));
for (const s of r.sessions) console.log(' sess day', s.day, 'off', s.off, s.kind, 'stage', s.stage, 'min', s.minutes, 'used', s.used, 'presented', s.presented, 'answered', s.answered, 'new', s.newSeen, 'unseenOpen', s.unseenOpen, '|', s.title);
const L = r.log; const by = (f) => { const m = {}; for (const x of L) { const k = f(x); m[k] = (m[k] || 0) + 1; } return m; };
console.log('kinds', JSON.stringify(by(x => x.k)), 'types', JSON.stringify(by(x => x.ty)));
const tests = L.filter(x => x.k !== 'study');
console.log('grades by type', JSON.stringify(Object.fromEntries(['name', 'point', 'mcq', 'exitcond', 'scenario', 'flash', 'contact', 'keydoor'].map(t => { const a = tests.filter(x => x.ty === t); return [t, a.length ? { n: a.length, g2: Math.round(100 * a.filter(x => x.g === 2).length / a.length), g1: Math.round(100 * a.filter(x => x.g === 1).length / a.length), g0: Math.round(100 * a.filter(x => x.g === 0).length / a.length), recall: a.filter(x => x.rc).length } : null]; }))));
// known answers graded slow
const known = tests.filter(x => x.mem && x.ty !== 'scenario'); console.log('known answers marked slow:', JSON.stringify(Object.fromEntries(['name', 'point', 'mcq', 'exitcond'].map(t => { const a = known.filter(x => x.ty === t); return [t, a.length ? Math.round(100 * a.filter(x => x.g === 1).length / a.length) + '% of ' + a.length : '-']; }))));
// repeats within 5 presentations
let rep = 0; for (let i = 0; i < L.length; i++) for (let j = Math.max(0, i - 5); j < i; j++) if (L[j].id === L[i].id && L[j].k !== 'study') { rep++; break; }
console.log('same item again within 5 presentations:', Math.round(100 * rep / L.length) + '%');
// presentations per item, max
const cnt = by(x => x.id); const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 6); console.log('most shown', JSON.stringify(top), 'median per item', Object.values(cnt).sort((a, b) => a - b)[Math.floor(Object.keys(cnt).length / 2)]);
// lag name -> point
const first = {}; for (const x of L) { if (!first[x.id]) first[x.id] = x.t; } const lags = Object.keys(first).filter(k => k.startsWith('pt:') && first['nm:' + k.slice(3)]).map(k => (first[k] - first['nm:' + k.slice(3)]) / 60000).sort((a, b) => a - b);
console.log('name->point lag minutes: median', lags.length ? Math.round(lags[Math.floor(lags.length / 2)]) : '-', 'max', lags.length ? Math.round(lags[lags.length - 1]) : '-', 'n', lags.length);
