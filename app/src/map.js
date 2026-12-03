/* ===== map: pan / zoom view over the base image with SVG layers in 0..1000 map units ===== */
const HOME_VIEW = [0.24, 0.19, 0.82, 0.81];
/* bottom to top. Place labels sit above the loot dots so they stay readable; their tap targets sit below, so a dot on top of a place can still be tapped */
const LAYER_ORDER = ['heat', 'areas', 'routes', 'loot', 'red', 'safes', 'keys', 'threats', 'exits', 'spawns', 'sp', 'labels', 'marks'];
const layerRank = n => { const i = LAYER_ORDER.indexOf(n); return i < 0 ? LAYER_ORDER.indexOf('labels') - 0.5 : i; };
const textW = (t, latin, cjk) => [...String(t)].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? cjk : latin), 0);
const MK_STYLE = {
  spawn: { c: '#62cfdc', shape: 'tri' }, regular: { c: '#5fca8a', shape: 'sq' }, paid: { c: '#f3a83c', shape: 'sq' }, conditional: { c: '#b9a3f7', shape: 'sq' },
  event: { c: '#ffc875', shape: 'sq' }, random: { c: '#e9c350', shape: 'sq' }, key: { c: '#b9a3f7', shape: 'dia' }, threat: { c: '#ff5c5c', shape: 'dia' },
  safe: { c: '#f3a83c', shape: 'dot' }, red: { c: '#ff5c5c', shape: 'dot' }, loot: { c: '#8fa3b6', shape: 'dot' }, pc: { c: '#62cfdc', shape: 'dot' },
};
function mkShape(shape, c, big) {
  const r = big ? 7 : 5;
  const a = { fill: c, stroke: '#070b10', 'stroke-width': 1.5 };
  if (shape === 'tri') return s('path', Object.assign({ d: `M0 ${-r - 1}L${r} ${r - 1}L${-r} ${r - 1}Z` }, a));
  if (shape === 'sq') return s('rect', Object.assign({ x: -r + 1, y: -r + 1, width: 2 * r - 2, height: 2 * r - 2, rx: 1.5 }, a));
  if (shape === 'dia') return s('path', Object.assign({ d: `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z` }, a));
  return s('circle', Object.assign({ r: big ? 5 : 3.6 }, a));
}
class MapView {
  constructor(host, opts = {}) {
    this.host = host; this.opts = opts; this.k = 1; this.tx = 0; this.ty = 0; this.layers = {}; this.tapFn = null; this.fitted = false; this.view = opts.view || HOME_VIEW;
    host.classList.add('map'); if (opts.small) host.classList.add('small'); if (opts.pick) host.classList.add('pick');
    host.tabIndex = 0; host.setAttribute('role', 'application');
    host.setAttribute('aria-label', 'Space City map. Drag to pan, scroll or pinch to zoom.');
    this.svg = s('svg', { viewBox: '0 0 1000 1000' });
    this.inner = h('div', { class: 'map-inner' }, h('img', { src: App.mapSrc, alt: '', draggable: 'false' }), this.svg);
    const btn = (t, label, fn) => h('button', { type: 'button', 'aria-label': label, title: label, onclick: e => { e.stopPropagation(); fn(); } }, t);
    this.ui = h('div', { class: 'map-ui' }, btn('+', 'Zoom in', () => this.zoomBy(1.5)), btn('−', 'Zoom out', () => this.zoomBy(1 / 1.5)), btn('⌂', 'Whole base', () => this.fit(HOME_VIEW)));
    host.append(this.inner, this.ui);
    if (opts.note) host.append(h('div', { class: 'map-note' }, opts.note));
    this.bind();
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(() => this.onResize()); this.ro.observe(host); }
    this.fit(this.view);
  }
  destroy() { if (this.ro) this.ro.disconnect(); }
  size() { const r = this.host.getBoundingClientRect(); return [r.width || this.host.clientWidth || 800, r.height || this.host.clientHeight || 600, r]; }
  onResize() { const [w, hh] = this.size(); if (!w || !hh) return; if (!this.fitted || this.lastW !== w || this.lastH !== hh) this.fit(this.view); }
  fit(b, pad = 1) {
    const [w, hh] = this.size(); this.view = b; this.lastW = w; this.lastH = hh; this.fitted = w > 0 && hh > 0;
    const bw = (b[2] - b[0]) * 1000, bh = (b[3] - b[1]) * 1000;
    this.k = Math.min(w / bw, hh / bh) * pad; this.kMin = Math.min(w, hh) / 1000 * 0.9;
    this.tx = w / 2 - ((b[0] + b[2]) / 2) * 1000 * this.k; this.ty = hh / 2 - ((b[1] + b[3]) / 2) * 1000 * this.k;
    this.apply();
  }
  focus(x, y, k) {
    const [w, hh] = this.size(); const base = Math.min(w, hh) / 1000;
    this.k = clamp(base * (k || 2.4), this.kMin || 0.2, 9); this.tx = w / 2 - x * 1000 * this.k; this.ty = hh / 2 - y * 1000 * this.k; this.view = this.currentView(); this.apply();
  }
  currentView() { const [w, hh] = this.size(); return [(-this.tx) / (1000 * this.k), (-this.ty) / (1000 * this.k), (w - this.tx) / (1000 * this.k), (hh - this.ty) / (1000 * this.k)]; }
  apply() {
    const [w, hh] = this.size(); const span = 1000 * this.k;
    this.tx = clamp(this.tx, w / 2 - span, w / 2); this.ty = clamp(this.ty, hh / 2 - span, hh / 2);
    this.inner.style.transform = `translate(${this.tx.toFixed(1)}px, ${this.ty.toFixed(1)}px) scale(${this.k.toFixed(4)})`;
    this.svg.style.setProperty('--inv', (1 / this.k).toFixed(4));
    const base = Math.min(w, hh) / 1000; const z = this.k / (base || 1);
    this.host.dataset.z = z < 1.25 ? 'far' : z < 2.4 ? 'mid' : 'near';
    this.declutter();
  }
  /* hide area labels that would overlap a more important one at this zoom; a hidden label leaves a small pip */
  declutter() {
    const placed = [], k = this.k, z = this.host.dataset.z, lab = this.labels || {};
    const hits = box => placed.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
    const shown = name => !(name === 'keys' && z !== 'near') && !(name === 'threats' && z === 'far'); /* same zoom rules as the stylesheet */
    const run = (list, boxOf, cls) => { for (const o of list || []) { const box = boxOf(o); const hide = !o.el.classList.contains('sel') && hits(box); o.el.classList.toggle(cls, hide); if (o.lab) o.lab.classList.toggle(cls, hide); if (!hide) placed.push(box); } };
    const mkBox = o => { const cx = o.x * 1000 * k, cy = o.y * 1000 * k; return [cx - 8, cy - 9, cx + 13 + o.w, cy + 8]; };
    const first = ['spawns', 'sp', 'exits'];
    for (const name of first) run(lab[name], mkBox, 'nolabel');
    run(this.areaEls, o => { const cx = o.a.x * 1000 * k, cy = o.a.y * 1000 * k; return [cx - o.w / 2 - 5, cy - 13, cx + o.w / 2 + 5, cy + (o.two ? 21 : 6)]; }, 'mini');
    for (const name in lab) if (!first.includes(name) && shown(name)) run(lab[name], mkBox, 'nolabel');
  }
  zoomAt(cx, cy, f) {
    const k2 = clamp(this.k * f, this.kMin || 0.2, 9); const q = k2 / this.k;
    this.tx = cx - (cx - this.tx) * q; this.ty = cy - (cy - this.ty) * q; this.k = k2; this.view = this.currentView(); this.apply();
  }
  zoomBy(f) { const [w, hh] = this.size(); this.zoomAt(w / 2, hh / 2, f); }
  toMap(clientX, clientY) { const r = this.host.getBoundingClientRect(); return [(clientX - r.left - this.tx) / (1000 * this.k), (clientY - r.top - this.ty) / (1000 * this.k)]; }
  bind() {
    const host = this.host; const pts = new Map(); let moved = 0, pinch = 0;
    host.addEventListener('pointerdown', e => {
      if (e.target.closest && e.target.closest('.map-ui')) return;
      try { host.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) moved = 0;
      const nt = host.querySelector('.map-note'); if (nt) nt.hidden = true;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    host.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 1) { this.tx += dx; this.ty += dy; moved += Math.abs(dx) + Math.abs(dy); this.view = this.currentView(); this.apply(); }
      else if (pts.size === 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const r = host.getBoundingClientRect();
        if (pinch > 0 && d > 0) this.zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinch);
        pinch = d; moved += 10;
      }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      const single = pts.size === 1; pts.delete(e.pointerId);
      if (e.type === 'pointerup' && single && moved < 7) this.tap(e);
    };
    host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
    host.addEventListener('wheel', e => { e.preventDefault(); const r = host.getBoundingClientRect(); this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0016)); }, { passive: false });
    host.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && this.tapFn && this.opts.pick && e.target === host) {
        /* keyboard answer: the spot under the centre ring */
        const [w, hh, r] = this.size(); const [x, y] = this.toMap(r.left + w / 2, r.top + hh / 2);
        if (this.tapFn({ x, y, id: null }) !== false) { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      const step = 60; let used = true; host.classList.add('kbd');
      if (e.key === '+' || e.key === '=') this.zoomBy(1.4); else if (e.key === '-') this.zoomBy(1 / 1.4); else if (e.key === '0') this.fit(HOME_VIEW);
      else if (e.key === 'ArrowLeft') this.tx += step; else if (e.key === 'ArrowRight') this.tx -= step; else if (e.key === 'ArrowUp') this.ty += step; else if (e.key === 'ArrowDown') this.ty -= step; else used = false;
      if (used) { e.preventDefault(); this.view = this.currentView(); this.apply(); }
    });
  }
  tap(e) {
    if (!this.tapFn) return;
    let id = null;
    const el = document.elementFromPoint ? document.elementFromPoint(e.clientX, e.clientY) : null;
    const m = el && el.closest ? el.closest('[data-id]') : null;
    if (m && this.host.contains(m)) id = m.getAttribute('data-id');
    const [x, y] = this.toMap(e.clientX, e.clientY);
    this.tapFn({ x, y, id });
  }
  onTap(fn) { this.tapFn = fn; return this; }
  layer(name) {
    if (!this.layers[name]) {
      const g = s('g', { 'data-layer': name }); const above = [...this.svg.children].find(c => layerRank(c.getAttribute('data-layer')) > layerRank(name));
      this.svg.insertBefore(g, above || null); this.layers[name] = g;
    }
    return this.layers[name];
  }
  clearLayer(name) { if (this.layers[name]) clear(this.layers[name]); }
  show(name, on) { if (this.layers[name]) this.layers[name].style.display = on ? '' : 'none'; }
  setAreas(list) {
    const g = clear(this.layer('areas')), gl = clear(this.layer('labels')); const L = App.state.settings.lang; this.areaEls = [];
    const order = list.filter(a => typeof a.x === 'number').map((a, i) => [a, i]).sort((p, q) => ((q[0].value || 0) + (q[0].heat || 0)) - ((p[0].value || 0) + (p[0].heat || 0)) || p[1] - q[1]).map(p => p[0]);
    const width = t => textW(t, 7.5, 12.5);
    for (const a of order) {
      const en = a.label || a.en || a.zh; const one = L === 'zh' ? a.zh || en : en; const two = L === 'both' && !!a.zh;
      const pos = { '--x': a.x * 1000 + 'px', '--y': a.y * 1000 + 'px' };
      const m = s('g', { class: 'mk area', 'data-id': a.id, style: pos }, s('circle', { class: 'dot', r: 22 }), s('circle', { class: 'pip', r: 3.2 }));
      const lab = s('g', { class: 'mk area lab', 'data-lab': a.id, 'data-id': a.id, style: pos }, s('text', { y: 0 }, one), two ? s('text', { class: 'zh', y: 14 }, a.zh) : null);
      m.addEventListener('pointerenter', () => lab.classList.add('hov')); m.addEventListener('pointerleave', () => lab.classList.remove('hov'));
      g.append(m); gl.append(lab); this.areaEls.push({ a, el: m, lab, w: Math.max(width(one), two ? width(a.zh) * 0.9 : 0), two });
    }
    this.declutter();
  }
  setMarkers(name, list) {
    const g = clear(this.layer(name)); const lab = (this.labels = this.labels || {}); lab[name] = [];
    for (const m of list) {
      if (typeof m.x !== 'number') continue;
      const st = MK_STYLE[m.style] || MK_STYLE.loot;
      const el = s('g', { class: 'mk', 'data-id': m.id || null, style: { '--x': m.x * 1000 + 'px', '--y': m.y * 1000 + 'px' } }, m.id ? s('circle', { class: 'hit', r: 15 }) : null, mkShape(st.shape, m.color || st.c, m.big),
        m.label ? s('text', { x: 9, y: 4 }, m.label) : null, m.title ? s('title', null, m.title) : null);
      g.append(el);
      if (m.label) lab[name].push({ x: m.x, y: m.y, el, w: textW(m.label, 6.9, 12) });
    }
    this.declutter();
  }
  setRoutes(routes) {
    const g = clear(this.layer('routes'));
    for (const r of routes) {
      if (!r.path || r.path.length < 2) continue;
      g.append(s('path', { class: 'route ' + (r.kind || ''), d: 'M' + r.path.map(p => (p[0] * 1000).toFixed(1) + ' ' + (p[1] * 1000).toFixed(1)).join('L') }));
    }
  }
  setHeat(points) {
    const g = clear(this.layer('heat'));
    for (const p of points) g.append(s('circle', { class: 'heat', cx: p[0] * 1000, cy: p[1] * 1000, r: 11 }));
  }
  /* rings and crosses for feedback; kind: 'ok' | 'no' | 'you' */
  mark(x, y, kind, label, side, partner) {
    const g = this.layer('marks'); const c = kind === 'ok' ? '#5fca8a' : kind === 'no' ? '#f2695c' : '#ffc875';
    let at = { x: 18, y: 5 };
    if (label) {
      const [w] = this.size(); const px = x * 1000 * this.k + this.tx, lw = textW(label, 7.2, 12.5) + 24; const L = { x: -18, y: 5, 'text-anchor': 'end' };
      const fitsR = px + lw <= w - 4, fitsL = px - lw >= 4;
      const under = { x: 0, y: 32, 'text-anchor': 'middle' }, over = { x: 0, y: -22, 'text-anchor': 'middle' };
      /* A pair of marks asks for opposite sides. When a side has no room, or the label would run across the other mark, the label goes
         over or under its own mark, on the side away from the other one. */
      const py = y * 1000 * this.k + this.ty, qx = partner ? partner.x * 1000 * this.k + this.tx : null, qy = partner ? partner.y * 1000 * this.k + this.ty : null;
      const away = partner ? (Math.abs(qy - py) > 10 ? (qy > py ? over : under) : (qx > px ? over : under)) : null;
      const crosses = l => partner && Math.abs(qy - py) < 16 && (l ? qx < px && qx > px - lw - 8 : qx > px && qx < px + lw + 8);
      if (side === 'l') at = fitsL && !crosses(true) ? L : away || under;
      else if (side === 'r') at = fitsR && !crosses(false) ? at : away || over;
      else if (!fitsR) at = fitsL ? L : under;
      if (at === over || at === under) {
        /* a label over or under its mark stays inside the map: flipped at the top and bottom edge, shifted sideways at the left and right edge */
        const hh = this.size()[1]; if (at === over && py < 34) at = under; else if (at === under && py > hh - 44) at = over;
        const half = (lw - 24) / 2 + 4, cx = clamp(px, half + 2, Math.max(half + 2, w - half - 2)); at = Object.assign({}, at, { x: Math.round(cx - px) });
        /* still across the other mark (two places close together on a narrow screen): one line further out, past that mark, if the map has room */
        if (partner && Math.abs(qx - (px + at.x)) < half + 16 && Math.abs(qy - (py + at.y)) < 24) {
          const ny = at.y < 0 ? Math.min(at.y, Math.round(qy - py) - 22) : Math.max(at.y, Math.round(qy - py) + 34);
          if (py + ny > 16 && py + ny < hh - 8) at = Object.assign({}, at, { y: ny });
        }
      }
    }
    const el = s('g', { class: 'mk', style: { '--x': x * 1000 + 'px', '--y': y * 1000 + 'px' } },
      kind === 'you' ? s('path', { d: 'M-7 -7L7 7M7 -7L-7 7', stroke: c, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' }) : s('circle', { r: 13, fill: 'none', stroke: c, 'stroke-width': 3 }),
      kind !== 'you' ? s('circle', { r: 3, fill: c }) : null,
      label ? s('text', at, label) : null);
    g.append(el); return el;
  }
  /* a thin line from the learner's tap to the right spot shows how far off it was */
  link(x1, y1, x2, y2) { this.layer('marks').append(s('line', { class: 'miss', x1: x1 * 1000, y1: y1 * 1000, x2: x2 * 1000, y2: y2 * 1000 })); }
  clearMarks() { this.clearLayer('marks'); }
  select(id) {
    this.svg.querySelectorAll('.mk.sel').forEach(e => e.classList.remove('sel'));
    if (id) this.svg.querySelectorAll('[data-id="' + id + '"]').forEach(e => e.classList.add('sel'));
    this.declutter();
  }
}
function placeAt(x, y, list, skip) { return (list || []).find(q => q !== skip && typeof q.x === 'number' && hitPlace(q, x, y)) || null; }
function hitPlace(p, x, y) {
  if (p.bbox && x >= p.bbox[0] && x <= p.bbox[2] && y >= p.bbox[1] && y <= p.bbox[3]) return true;
  return Math.hypot(x - p.x, y - p.y) <= (p.r || 0.035);
}
