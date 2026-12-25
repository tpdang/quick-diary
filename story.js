/* The trip as a story on a map: what comes after what, where, and the way between. No screen in it, so Node can test it (test/story.test.js).
 * A place is [longitude, latitude], as maps write it. */
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Core;
  const RAD = Math.PI / 180, km = (a, b) => C.km(a[1], a[0], b[1], b[0]), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- the story: every moment in order ----------
  /** Where a photo was taken: its own spot, else its box's. */
  const spotOf = (p, i) => p.la != null ? [p.lo, p.la] : i && i.lat != null ? [i.lon, i.lat] : null;
  /**
   * Where a box's photos go on the map: photo id -> spot. Photos of one stop share one, in the middle: indoors an iPhone only guesses, and two taken in the same hotel
   * were on both sides of the street (owner, 2026-12-23). A box at an exact place has all of its photos there.
   */
  function spotsOf(i) {
    const o = new Map(); if (i.g && i.lat != null) { i.ps.forEach(p => o.set(p.i, [i.lon, i.lat])); return o; }
    for (const l of C.stops(i.ps)) { const c = C.centre(l), at = c ? [c[1], c[0]] : null; if (at) l.forEach(p => o.set(p.i, p.la != null ? at : null)); } o.forEach((v, k) => { if (!v) o.delete(k); }); return o;
  }
  function middle(l) { // (the spot in the middle of the crowd, not an average out in a lake)
    if (l.length < 3) return l[0] || null; const s = l.length > 60 ? l.filter((_, i) => i % Math.ceil(l.length / 60) === 0) : l;
    let best = null, d = Infinity; for (const a of s) { let t = 0; for (const b of s) t += km(a, b); if (t < d) { d = t; best = a; } } return best;
  }
  /**
   * The trip in slides: {k: 'sum'}, then for each day {k: 'day'} when it has a title or words before its first box, and one for each box
   * (k: 'ph' photos and videos, 'ev' an event) with the words under it. at: where it is (null: nobody knows yet), pts: every known spot in it, in time order.
   * find(text, near): a place for an event's address or a name you typed ({at, name} or null).
   */
  function slides(trip, days, find) {
    const out = [{ k: 'sum', key: 'sum', lines: [], pts: [] }]; let near = null;
    for (const d of days) {
      const n = C.daysBetween(trip.start, d.y) + 1, items = C.tidy(d.items || []), first = C.lines(items[0].t), cards = items.filter(i => i.k !== 't');
      const known = cards.some(i => i.lat != null), typed = !known && d.place && find ? find(d.place, near) : null, own = known ? null : typed ? typed.at : d.here && d.here.lat != null ? [d.here.lon, d.here.lat] : null; // (the day's own place counts when nothing in it has one)
      if (d.title || first.length || own) { const at = own; if (at) near = at; out.push({ k: 'day', key: 'd' + d.y, y: d.y, n, name: d.title || C.fmtDay(d.y, true), lines: first, ps: [], at, pts: at ? [at] : [], t: C.daysBetween(trip.start, d.y) * 1440 + 240 }); }
      items.forEach((i, k) => {
        if (i.k === 't') return; const s = { k: i.k, key: i.id, id: i.id, y: d.y, n, m: i.m, e: i.e, t: C.daysBetween(trip.start, d.y) * 1440 + i.m, name: i.k === 'ph' ? i.name || i.pl || '' : i.name, spot: C.isSpot(i), g: i.g, u: i.u, loc: i.loc, lines: C.lines(items[k + 1].t), ps: i.k === 'ph' ? i.ps : [], at: null, pts: [] };
        if (i.k === 'ph') { s.spots = spotsOf(i); s.pts = i.ps.filter(p => s.spots.has(p.i)).map(p => s.spots.get(p.i)); if (!s.pts.length && i.lat != null) s.pts = [[i.lon, i.lat]]; s.at = middle(s.pts); } else if (i.lat != null) { s.at = [i.lon, i.lat]; s.pts = [s.at]; }
        if (!s.at && find) { const t = i.g ? '' : i.k === 'ev' ? i.loc || (/flight|airport|→|✈/i.test(i.name) ? i.name : '') : i.name; const f = t && find(t, near); if (f) { s.at = f.at; s.pts = [f.at]; s.guess = f.name; } }
        if (s.at) near = s.at; out.push(s);
      });
    }
    const nth = {}; for (const s of out) if (s.at && (s.k === 'ph' || s.spot)) s.no = nth[s.y] = (nth[s.y] || 0) + 1; // (each day's places in order: 1, 2, 3 …)
    let last = null; for (const s of out) { if (s.at) last = s.at; else s.near = last; } last = null; for (let i = out.length - 1; i >= 0; i--) { if (out[i].at) last = out[i].at; else if (!out[i].near) out[i].near = last; }
    return out;
  }

  /** Numbers in few characters: [1, 2, 3] is "1–3", [1, 4] is "1, 4", a long mix is "1, 4 …". */
  function ranges(l) {
    const u = [...new Set(l)].sort((a, b) => a - b), r = []; for (const x of u) { const q = r[r.length - 1]; if (q && x === q[1] + 1) q[1] = x; else r.push([x, x]); }
    const t = r.map(([a, b]) => a === b ? '' + a : b === a + 1 && r.length > 1 ? a + ', ' + b : a + '–' + b); return t.length > 2 ? t.slice(0, 2).join(', ') + ' …' : t.join(', ');
  }

  // ---------- a color for each day ----------
  /** All near blue, days next to each other well apart; after six they come again darker (or lighter), then from the start. A day keeps its color as the trip grows. */
  const HUES = [256, 196, 292, 228, 310, 176];
  function oklch(L, C, h) {
    const a = C * Math.cos(h * RAD), b = C * Math.sin(h * RAD), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3, c = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
    if (C > .02 && c.some(x => x < -.0005 || x > 1.0005)) return oklch(L, C - .01, h); return '#' + c.map(x => { x = clamp(x, 0, 1); return Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)).toString(16).padStart(2, '0'); }).join('');
  }
  const dayColor = (n, dark) => { const k = (((n - 1) % 12) + 12) % 12, two = k > 5; return dark ? oklch(two ? .68 : .8, .13, HUES[k % 6]) : oklch(two ? .41 : .53, .17, HUES[k % 6]); };

  // ---------- the way between ----------
  const vec = p => { const a = p[0] * RAD, b = p[1] * RAD; return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]; }, unvec = v => { const n = Math.hypot(...v) || 1; return [Math.atan2(v[1], v[0]) / RAD, Math.asin(clamp(v[2] / n, -1, 1)) / RAD]; };
  /** Longitudes that run on past the date line instead of jumping to the other side of the world. */
  const near = (lon, to) => { while (lon - to > 180) lon -= 360; while (lon - to < -180) lon += 360; return lon; };
  const unroll = l => { for (let i = 1; i < l.length; i++) l[i] = [near(l[i][0], l[i - 1][0]), l[i][1]]; return l; };
  /** The shortest way over the globe, as a plane goes. */
  function arc(a, b, n) {
    const u = vec(a), v = vec(b), w = Math.acos(clamp(u[0] * v[0] + u[1] * v[1] + u[2] * v[2], -1, 1)); if (w < 1e-6 || Math.PI - w < 1e-3) return [a, b];
    n = n || Math.round(clamp(w / RAD * 1.6, 12, 160)); return unroll(Array.from({ length: n + 1 }, (_, i) => { const t = i / n, p = Math.sin((1 - t) * w) / Math.sin(w), q = Math.sin(t * w) / Math.sin(w); return i === 0 ? a.slice() : i === n ? b.slice() : unvec([0, 1, 2].map(k => p * u[k] + q * v[k])); }));
  }
  /** A soft line through all the points (centripetal Catmull-Rom: no loops or overshoot between uneven gaps). Returns one list per gap. */
  function soft(p) {
    if (p.length < 3) return p.slice(1).map((b, i) => [p[i], b]); const out = [], T = (t, a, b) => t + Math.max(1e-9, Math.hypot(b[0] - a[0], b[1] - a[1])) ** .5;
    for (let i = 0; i < p.length - 1; i++) {
      const b = p[i], c = p[i + 1], a = p[i - 1] || [2 * b[0] - c[0], 2 * b[1] - c[1]], d = p[i + 2] || [2 * c[0] - b[0], 2 * c[1] - b[1]], t0 = 0, t1 = T(t0, a, b), t2 = T(t1, b, c), t3 = T(t2, c, d), l = [b], mix = (x, y, s, e, t) => [(e - t) / (e - s) * x[0] + (t - s) / (e - s) * y[0], (e - t) / (e - s) * x[1] + (t - s) / (e - s) * y[1]];
      for (let k = 1; k < 8; k++) { const t = t1 + (t2 - t1) * k / 8, A = mix(a, b, t0, t1, t), B = mix(b, c, t1, t2, t), D = mix(c, d, t2, t3, t); l.push(mix(mix(A, B, t0, t2, t), mix(B, D, t1, t3, t), t1, t2, t)); } l.push(c); out.push(l);
    }
    return out;
  }
  /** Far, or faster than any train: that was a plane. (Clocks change on the way, so the time is only a hint.) */
  const flew = (d, min) => d > 1200 || (d > 300 && min > 0 && d / (min / 60) > 280);
  /** One moment's own part of the way: where you were on the whole, in up to six steps. Hundreds of photos back and forth at a temple aren't a scribble on the map. */
  function steps(l) {
    if (l.length < 2) return l; let far = 0; for (const x of l) far = Math.max(far, km(l[0], x)); const k = Math.min(l.length, Math.max(1, Math.min(6, Math.round(far / .25)))); if (k === 1) return [middle(l)];
    return Array.from({ length: k }, (_, j) => { const part = l.slice(Math.floor(j * l.length / k), Math.floor((j + 1) * l.length / k)); return [part.reduce((a, x) => a + near(x[0], l[0][0]), 0) / part.length, part.reduce((a, x) => a + x[1], 0) / part.length]; });
  }
  /** The whole way: [{i: the slide it leads to, fly, km, c: points}], unbroken from the first spot to the last. */
  function route(sl) {
    const p = []; sl.forEach((s, i) => { const l = steps(s.pts), n = l.length; l.forEach((at, k) => { const q = p[p.length - 1]; if (q && km(q.at, at) < .025) return; p.push({ at, i, t: s.t + (n > 1 ? (s.e - s.m || 0) * k / (n - 1) : 0) }); }); });
    if (p.length < 2) return []; const at = unroll(p.map(x => x.at.slice())), out = []; let run = [0];
    const end = () => { if (run.length > 1) soft(run.map(k => at[k])).forEach((c, j) => { const a = run[j], b = run[j + 1]; out.push({ i: p[b].i, fly: false, km: km(at[a], at[b]), c }); }); };
    for (let k = 1; k < p.length; k++) { const d = km(at[k - 1], at[k]); if (d < 120) { run.push(k); continue; } end(); run = [k]; const c = arc(at[k - 1], at[k]), off = at[k - 1][0] - c[0][0]; out.push({ i: p[k].i, fly: flew(d, p[k].t - p[k - 1].t), km: d, c: c.map(q => [q[0] + off, q[1]]) }); } end();
    return out;
  }
  /** Walks along a line: at(t) for t from 0 to 1 gives {p: the point, h: the heading, c: the line up to there}. */
  function walker(c) {
    const s = [0]; for (let i = 1; i < c.length; i++) s.push(s[i - 1] + km(c[i - 1], c[i])); const L = s[s.length - 1];
    const heading = (a, b) => { const x = Math.sin((b[0] - a[0]) * RAD) * Math.cos(b[1] * RAD), y = Math.cos(a[1] * RAD) * Math.sin(b[1] * RAD) - Math.sin(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.cos((b[0] - a[0]) * RAD); return (Math.atan2(x, y) / RAD + 360) % 360; };
    return { km: L, at(t) { if (!L) return { p: c[c.length - 1], h: 0, c }; const d = clamp(t, 0, 1) * L; let i = 1; { let lo = 1, hi = c.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < d) lo = m + 1; else hi = m; } i = lo; } const f = (d - s[i - 1]) / (s[i] - s[i - 1] || 1), a = c[i - 1], b = c[i], p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; return { p, h: heading(a, b), c: [...c.slice(0, i), p] }; } };
  }
  /** A camera for some spots: their middle on the globe and how far they reach from it (in degrees). */
  function reach(pts) {
    if (!pts.length) return null; const m = pts.map(vec).reduce((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]); let c = Math.hypot(...m) < 1e-6 ? pts[0].slice() : unvec(m); const far = q => Math.max(...pts.map(p => km(q, p))) / 111.2;
    let step = far(c) / 2, r = far(c); for (let k = 0; k < 40 && step > .01; k++) { let better = 0; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = [c[0] + x * step / Math.max(.2, Math.cos(c[1] * RAD)), clamp(c[1] + y * step, -80, 80)], f = far(q); if (f < r) { r = f; c = q; better = 1; } } if (!better) step /= 2; }
    return { at: [near(c[0], 0), c[1]], deg: r };
  }

  // ---------- pictures on the map ----------
  const merc = p => [(p[0] + 180) / 360, .5 - Math.log(Math.tan(Math.PI / 4 + clamp(p[1], -85, 85) * RAD / 2)) / (2 * Math.PI)], unmerc = q => [q[0] * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * q[1]))) / RAD];
  const TOP = 19;
  /** Everything that gets a pin: each photo and video with a spot, and boxes without pictures. rank: who represents a group (its box's best picture first). */
  function pins(sl) {
    const out = []; sl.forEach((s, i) => { if (s.k === 'ph') { const lead = C.highlights({ items: [{ k: 'ph', ps: s.ps }] }, 1)[0]; s.ps.forEach(p => { const at = s.spots.get(p.i) || s.at; if (at) out.push({ at, i, p, rank: (p === lead ? 1e6 : 0) + (p.v ? 0 : 1e3) + s.ps.length }); }); } else if (s.at) out.push({ at: s.at, i, p: null, rank: -1 }); }); return out;
  }
  /**
   * The pins grouped for every zoom (0 to 19): at each, no two are closer than R pixels. Groups only ever split when you zoom in, and
   * each keeps the picture of its most telling one, so nothing jumps about. Thousands take a few hundredths of a second, once.
   */
  function groups(items, R) {
    const lev = []; let cur = items.map((it, k) => { const [x, y] = merc(it.at); return { x, y, n: 1, top: k, kids: null, id: 'p' + k }; });
    for (let z = TOP; z >= 0; z--) {
      const r = R / (512 * 2 ** z), g = new Map(), key = (x, y) => x * 4194304 + y; cur.forEach((c, k) => { const q = key(Math.floor(c.x / r), Math.floor(c.y / r)), l = g.get(q); if (l) l.push(k); else g.set(q, [k]); });
      const used = new Uint8Array(cur.length), next = [], order = cur.map((_, k) => k).sort((a, b) => cur[b].n - cur[a].n || a - b);
      for (const k of order) {
        if (used[k]) continue; used[k] = 1; const c = cur[k], gx = Math.floor(c.x / r), gy = Math.floor(c.y / r), m = [c]; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of g.get(key(gx + dx, gy + dy)) || []) if (!used[j] && Math.hypot(cur[j].x - c.x, cur[j].y - c.y) < r) { used[j] = 1; m.push(cur[j]); }
        if (m.length === 1) { next.push(c); continue; } let n = 0, x = 0, y = 0, top = -1; for (const q of m) { n += q.n; x += q.x * q.n; y += q.y * q.n; if (top < 0 || items[q.top].rank > items[top].rank || (items[q.top].rank === items[top].rank && q.top < top)) top = q.top; } next.push({ x: x / n, y: y / n, n, top, kids: m, id: 'g' + z + '_' + m[0].id });
      }
      lev[z] = next; cur = next;
    }
    return lev;
  }
  const leaves = c => { const o = [], st = [c]; while (st.length) { const q = st.pop(); if (q.kids) st.push(...q.kids); else o.push(q.top); } return o.sort((a, b) => a - b); };
  /** The zoom at which a group splits (TOP + 1: never, all in one spot). */
  function splits(lev, c) { for (let z = 0; z <= TOP; z++) { if (!lev[z].some(q => q === c)) continue; let k = z; while (k <= TOP && lev[k].includes(c)) k++; return k; } return TOP + 1; }

  // ---------- the film: which moments to stop at, so a long trip stays short ----------
  function film(sl, most) {
    most = most || 30; const w = s => s.k === 'ph' ? 1 + Math.log2(1 + s.ps.length) + Math.min(3, s.lines.length) * .7 : s.k === 'day' ? (s.lines.length || !/day, /.test(s.name) ? .9 + Math.min(3, s.lines.length) * .7 : 0) : (s.lines.length ? 1.2 + s.lines.length * .5 : s.at ? .6 : 0), l = sl.map((s, i) => ({ i, s, w: s.k === 'sum' ? 0 : w(s) })).filter(x => x.w > 0), keep = new Set();
    const by = {}; l.forEach(x => { if (!by[x.s.y] || by[x.s.y].w < x.w) by[x.s.y] = x; }); const best = Object.values(by); (best.length > most ? best.filter((_, k) => Math.floor(k * most / best.length) !== Math.floor((k - 1) * most / best.length)) : best).forEach(x => keep.add(x.i));
    for (const x of l.slice().sort((a, b) => b.w - a.w || a.i - b.i)) { if (keep.size >= most) break; keep.add(x.i); } return [...keep].sort((a, b) => a - b);
  }

  // ---------- from one view of the map to the next ----------
  /**
   * The way between two views ({center, zoom, pitch, bearing, padding}), as at(0) to at(1): close ones slide, far ones rise first and come down again (van Wijk & Nuij, "Smooth and efficient zooming and panning", as the map's own flights).
   * size: the screen's longer side. S: how much there is to see on the way; a street further is under 1, across the world about 13.
   */
  function path(a, b, size) {
    const rho = 1.35, r2 = rho * rho, p = merc(a.center), q = merc(b.center), dx = q[0] - p[0] - Math.round(q[0] - p[0]), dy = q[1] - p[1], w0 = size, w1 = size * 2 ** (a.zoom - b.zoom), d = Math.hypot(dx, dy) * 512 * 2 ** a.zoom, far = d > .5, r = w => { const x = (w1 * w1 - w0 * w0 + (w ? -1 : 1) * r2 * r2 * d * d) / (2 * (w ? w1 : w0) * r2 * d); return -Math.asinh(x); };
    const r0 = far ? r(0) : 0, L = far ? (r(1) - r0) / rho : Math.abs(Math.log(w1 / w0)) / rho, ok = L > 1e-6, turn = ((b.bearing - a.bearing + 540) % 360) - 180, mix = (x, y, t) => x + (y - x) * t, cap = z => z < 4 ? 0 : (z - 4) * 10, flat = a.pitch <= cap(a.zoom) + 1 && b.pitch <= cap(b.zoom) + 1; // (high up it looks straight down)
    return { S: L, at(t) {
      if (t <= 0) return a; if (t >= 1) return b; const s = t * L, k = far && ok ? Math.cosh(r0) / Math.cosh(r0 + rho * s) : ok ? Math.exp((w1 < w0 ? -1 : 1) * rho * s) : 1, u = far && ok ? w0 * (Math.cosh(r0) * Math.tanh(r0 + rho * s) - Math.sinh(r0)) / r2 / d : t, zoom = a.zoom - Math.log2(k), pitch = mix(a.pitch, b.pitch, t);
      return { center: unmerc([p[0] + dx * u, p[1] + dy * u]), zoom, pitch: flat ? Math.min(pitch, Math.max(cap(zoom), 0)) : pitch, bearing: a.bearing + turn * t, padding: Object.fromEntries(Object.keys(b.padding || {}).map(k => [k, mix((a.padding || b.padding)[k] || 0, b.padding[k], t)])) };
    } };
  }

  // ---------- keeping the map for later: which squares of it ----------
  /** The squares around every spot, zoom by zoom, until `most` of them: everywhere gets the same detail. */
  function squares(pts, most, deep) {
    const out = [], had = new Set(), add = (z, x, y) => { const n = 2 ** z; if (y < 0 || y >= n || out.length >= most) return; x = ((x % n) + n) % n; const k = z + '/' + x + '/' + y; if (!had.has(k)) { had.add(k); out.push([z, x, y]); } };
    for (let z = 0; z <= 2; z++) for (let x = 0; x < 2 ** z; x++) for (let y = 0; y < 2 ** z; y++) add(z, x, y);
    for (let z = 3; z <= (deep || 14); z++) for (const p of pts) { const [x, y] = merc(p), n = 2 ** z, X = Math.floor(x * n), Y = Math.floor(y * n); add(z, X, Y); } // (the square itself first, everywhere)
    for (let z = 3; z <= (deep || 14); z++) for (const p of pts) { const [x, y] = merc(p), n = 2 ** z, X = Math.floor(x * n), Y = Math.floor(y * n); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) add(z, X + a, Y + b); }
    return out;
  }

  // ---------- places by name, with no signal ----------
  let regions; try { regions = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { regions = null; } const country = cc => { try { return regions ? regions.of(cc) : cc; } catch (e) { return cc; } };
  function places(towns, airports) {
    const by = new Map(), all = [], put = (k, x) => { const l = by.get(k); if (l) l.push(x); else by.set(k, [x]); };
    for (const t of towns.split('\n')) { const f = t.split('\t'); if (!f[4]) continue; const x = { k: 'town', name: f[0], cc: f[1], st: f[2], at: [+f[4], +f[3]], w: +f[5] || 0, f: C.fold(f[0]) }; all.push(x); put(x.f, x); }
    const air = new Map(); for (const t of airports.split('\n')) { const f = t.split('\t'); if (!f[5]) continue; const x = { k: 'air', code: f[0], name: f[1].split(' / ')[0], town: f[2], cc: f[3], st: '', at: [+f[5], +f[4]], w: f[6] === 'L' ? 900 : 60 }; x.f = C.fold(x.name + ' ' + x.town); air.set(f[0], x); all.push(x); }
    return { by, air, all };
  }
  const nameOf = x => x.k === 'air' ? x.name + ' (' + x.code + ')' : x.name + ', ' + (x.st || country(x.cc));
  /** A place for free text: an airport ("MSP", "msp airport", "Haneda Airport"), or a town in an address, told apart by its country, else by size and by what's near. */
  function find(P, text, close) {
    const t = String(text || '').trim(); if (!t) return null; const code = (t.match(/\b[A-Z]{3}\b/g) || []).find(c => P.air.has(c) && (t === c || /airport|flight|terminal|gate|→|✈|\bto\b|\(/i.test(t) || new RegExp('\\b' + C.fold(P.air.get(c).town) + '\\b').test(C.fold(t)))) || ((t.match(/\b([a-z]{3}) (?:international )?airport\b/i) || [])[1] || '').toUpperCase(); if (code && P.air.has(code)) return { at: P.air.get(code).at, name: nameOf(P.air.get(code)) };
    const am = C.fold(t).match(/\b([a-z][a-z .-]{2,30}?) (?:international |intl )?airport\b/); if (am) { const w = am[1].split(' ').pop(), l = P.all.filter(x => x.k === 'air' && x.f.split(' ').includes(w)).sort((a, b) => b.w - a.w); if (l[0]) return { at: l[0].at, name: nameOf(l[0]) }; }
    const parts = t.split(/[,\n]| - /).map(s => C.fold(s).replace(/\b[a-z]{0,2}\d[\d-]*\b/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean), hints = parts.concat(parts.flatMap(s => s.split(' '))); let best = null;
    const near1 = x => close ? km(close, x.at) : 0;
    parts.forEach((s, i) => { const c = s.replace(/ (city|shi|ku|prefecture)$/, ''); for (const q of new Set([s, c])) for (const x of P.by.get(q) || []) { const told = hints.some((h, j) => j !== i && (h === C.fold(country(x.cc)) || (x.st && h === x.st.toLowerCase()) || (h === x.cc.toLowerCase() && h.length === 2))); if (parts.length > 1 && !told && x.w < 100) continue; if (parts.length === 1 && x.w < 20 && !(close && near1(x) < 150)) continue; const score = (told ? 1e6 : 0) + x.w - (close ? Math.min(9e3, near1(x)) * .5 : 0) - i * 5; if (!best || score > best.score) best = { x, score }; } });
    return best ? { at: best.x.at, name: nameOf(best.x) } : null;
  }
  /** What you type in the search box: towns and airports, best first. */
  function search(P, q, close, n) {
    const f = C.fold(q).trim(); if (f.length < 2) return []; const out = []; const code = f.length === 3 && P.air.get(f.toUpperCase());
    for (const x of P.all) { const i = x.f.indexOf(f); if (i < 0 || (i && x.f[i - 1] !== ' ' && x.f[i - 1] !== '-')) continue; out.push({ x, s: (x.f === f ? 6 : i === 0 ? 3 : 1) + Math.log10(1 + x.w) * 1.6 - (close ? Math.min(1.5, km(close, x.at) / 4e3) : 0) }); }
    out.sort((a, b) => b.s - a.s); const l = out.slice(0, n || 6).map(o => o.x).filter(x => x !== code); if (code) l.unshift(code); return l.slice(0, n || 6).map(x => ({ at: x.at, name: nameOf(x), k: x.k }));
  }
  /** The trip in numbers, for its first card. */
  function numbers(sl, way) { const ps = sl.flatMap(s => s.ps || []), days = new Set(sl.filter(s => s.y).map(s => s.y)), v = ps.filter(p => p.v).length; return { days: days.size, km: Math.round(way.reduce((a, l) => a + l.km, 0)), photos: ps.length - v, videos: v, lost: sl.filter(s => (s.k === 'ph' || s.k === 'ev') && !s.at).length }; }

  const api = { slides, ranges, dayColor, route, arc, soft, unroll, walker, reach, pins, groups, leaves, splits, film, path, squares, places, find, search, numbers, merc, unmerc, km, spotOf, middle, nameOf, TOP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Story = api;
})(typeof self !== 'undefined' ? self : this);
