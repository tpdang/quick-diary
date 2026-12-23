/* QuickDiary's logic, with no screen in it, so Node can test it (test/core.test.js).
 *
 * A day is a list that always alternates: words, a fixed point, words, a fixed point, words.
 *   {k:'t', t:'line\nline'}                              your words, one line per dash
 *   {k:'ev', id, m, e, name, loc}                        a calendar event (m, e: minutes after the day's midnight)
 *   {k:'ph', id, m, e, ps, lat, lon, pl, name}           photos taken together (ps: [{i: photo id, s: its time in seconds, z: file size}])
 */
(function (root) {
  'use strict';
  const ROLL = 4 * 60; // a day ends at 4 AM: writing at 12:30 AM is still about the day before
  const p2 = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const at = y => { const [a, b, c] = y.split('-').map(Number); return new Date(a, b - 1, c, 12); };
  const addDays = (y, n) => { const d = at(y); d.setDate(d.getDate() + n); return ymd(d); };
  const daysBetween = (a, b) => Math.round((at(b) - at(a)) / 864e5);
  /** A clock time -> which diary day it belongs to, and the minutes after that day's midnight (1:10 AM is 25:10). */
  function place(y, min) { return min < ROLL ? { y: addDays(y, -1), m: min + 1440 } : { y, m: min }; }
  const today = d => { d = d || new Date(); return place(ymd(d), d.getHours() * 60 + d.getMinutes()).y; };
  const fmtTime = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; const h = Math.floor(m / 60); return (h % 12 || 12) + ':' + p2(m % 60) + (h < 12 ? ' AM' : ' PM'); };
  function fmtRange(a, b) {
    if (b == null || b - a < 2) return fmtTime(a);
    const x = fmtTime(a), y = fmtTime(b);
    return (x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x) + ' to ' + y;
  }
  const fmtDay = (y, long) => at(y).toLocaleDateString('en-US', long ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' });

  // ---------- the day's list ----------
  const lines = t => String(t || '').split('\n').map(s => s.trim()).filter(Boolean);
  const hasWords = d => !!(d && (d.title || (d.items || []).some(i => i.k === 't' && i.t.trim())));
  /** Two fixed points always have words (maybe none yet) between them, and there are words at both ends. */
  function tidy(items) {
    const out = [{ k: 't', t: '' }];
    for (const i of items || []) {
      const last = out[out.length - 1];
      if (i.k === 't') { if (last.k === 't') last.t = [last.t, i.t].filter(s => s.trim()).join('\n'); else out.push({ k: 't', t: i.t }); }
      else { if (last.k !== 't') out.push({ k: 't', t: '' }); out.push(i); }
    }
    if (out[out.length - 1].k !== 't') out.push({ k: 't', t: '' });
    return out;
  }
  /**
   * A new fixed point goes in time order among the others, and never between words and what they were written about:
   * words stay right under the point above them; at the top of the day, with nothing above, they stay on top of the one below.
   * fresh: ids that came in together with this one (words were never about those).
   */
  function insert(items, a, fresh) {
    items = tidy(items); const isNew = x => !!(fresh && fresh.has(x.id));
    let i = items.findIndex(x => x.k !== 't' && !x.mv && x.m > a.m);
    if (i < 0) i = items.length;
    const above = items[i - 2], below = items[i], at = below && !isNew(below) && (!above || isNew(above)) ? i - 1 : i;
    if (fresh) fresh.add(a.id);
    return tidy([...items.slice(0, at), a, ...items.slice(at)]);
  }
  /** In time order? Cards you dragged somewhere else yourself (mv) don't count: they stay where you put them. */
  const inOrder = items => (items || []).filter(x => x.k !== 't' && !x.mv).every((x, i, a) => !i || a[i - 1].m <= x.m);
  /** Puts the cards in time order. The words under a card go with it (so does a card placed there by hand); words at the top of the day stay there. */
  function order(items) {
    items = tidy(items); if (inOrder(items)) return items; const head = [items[0]], l = [];
    for (let i = 1; i < items.length; i += 2) { const c = items[i], w = items[i + 1]; if (c.mv) (l.length ? l[l.length - 1].x : head).push(c, w); else l.push({ m: c.m, x: [c, w] }); }
    return tidy([...head, ...l.sort((a, b) => a.m - b.m).flatMap(b => b.x)]);
  }
  /** After moving something by hand: a card that's no longer in its time order is marked, so nothing moves it back. */
  function settle(items, ids) { for (const id of ids) { const c = items.find(x => x.id === id); if (!c) continue; delete c.mv; if (!inOrder(items)) c.mv = 1; } return items; }
  /** Marks every card that's out of order as placed by hand. */
  function asPlaced(items) { let top = -1; for (const c of items) if (c.k !== 't' && !c.mv) { if (c.m < top) c.mv = 1; else top = c.m; } return items; }
  const remove = (items, id) => tidy((items || []).filter(x => x.id !== id));
  /** The day as one flat list, a line or a fixed point each: what dragging works on. */
  const flat = items => (items || []).flatMap(x => x.k === 't' ? lines(x.t).map(t => ({ k: 't', t })) : [x]);
  /** Puts the thing at place `from` of the flat list in front of the one at `to`. */
  function moveTo(items, from, to) { const f = flat(items), [x] = f.splice(from, 1); if (!x) return tidy(items); f.splice(to > from ? to - 1 : to, 0, x); return tidy(f); }
  const putAt = (items, x, to) => { const f = flat(items); f.splice(Math.min(to, f.length), 0, x); return tidy(f); };
  /** A photo group's times follow the photos in it. */
  function fit(g) { g.ps.sort((a, b) => a.s - b.s); g.m = Math.floor(g.ps[0].s / 60); g.e = Math.floor(g.ps[g.ps.length - 1].s / 60); return g; }
  const groupOf = (items, pid) => items.find(x => x.k === 'ph' && x.ps.some(p => p.i === pid));
  /** Takes one photo out of its group (an empty group goes too). */
  function dropPhoto(items, pid) { const g = groupOf(items, pid); if (!g) return tidy(items); g.ps = g.ps.filter(p => p.i !== pid); if (!g.ps.length) return remove(items, g.id); fit(g); return tidy(items); }
  /** Moves one photo: into another group (join), or to its own spot in the flat list (at). */
  function movePhoto(items, pid, to, id) {
    const g = groupOf(items, pid); if (!g || to.join === g.id) return tidy(items);
    const p = g.ps.find(x => x.i === pid);
    if (to.join) { const h = items.find(x => x.id === to.join); if (!h) return tidy(items); h.ps.push(p); fit(h); return dropPhoto2(items, g, pid); }
    if (g.ps.length === 1) return moveTo(items, flat(items).indexOf(g), to.at);
    const n = fit({ k: 'ph', id, ps: [p], lat: g.lat, lon: g.lon, pl: g.pl, name: g.name }); if (g.own) n.own = 1;
    return dropPhoto2(putAt(items, n, to.at), g, pid);
  }
  function dropPhoto2(items, g, pid) { g.ps = g.ps.filter(p => p.i !== pid); if (!g.ps.length) return remove(items, g.id); fit(g); return tidy(items); }
  /** Days from before v0.2 listed only the photos' times. `o`: which of the group's old small previews is this photo's. */
  function upgrade(items) {
    for (const g of items || []) if (g.k === 'ph' && !g.ps) { const n = g.ts.length, st = Math.max(1, Math.floor(n / 4)); g.ps = g.ts.map((s, k) => { const p = { i: g.id + '-' + k, s }; if (k % st === 0 && k / st < 4) p.o = k / st; return p; }); delete g.ts; delete g.n; }
    return items;
  }
  /** Moves a fixed point past one of your lines (or past the next fixed point, when there are no words between). */
  function move(items, id, dir) {
    const f = flat(items), i = f.findIndex(x => x.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= f.length) return tidy(items);
    [f[i], f[j]] = [f[j], f[i]];
    return tidy(f);
  }
  /** Your calendar choices, S: {off: [calendars turned off], never: [event names never to fill in], all: 'none' | 'one' | 'all'}. */
  const wanted = (e, S) => !(S.off || []).includes(e.c) && !(S.never || []).includes(fold(e.name).trim());
  /** All-day events worth a line on the day: by default only ones that last a single day (a week-long one isn't about any one day). */
  const allDay = (l, S) => S.all === 'none' ? [] : (l || []).filter(e => wanted(e, S) && (S.all === 'all' || !e.long)).map(e => e.name).filter((n, i, a) => a.indexOf(n) === i);
  /** Calendar events for the day: new ones go in, changed ones follow the calendar, ones you removed stay out. */
  function addEvents(day, evs, S) {
    let changed = false; const now = new Set(), neat = inOrder(day.items); S = S || {};
    for (const e of evs) if (!wanted(e, S) && day.items.some(x => x.id === e.id)) { day.items = remove(day.items, e.id); changed = true; } // (your words stay)
    evs = evs.filter(e => wanted(e, S));
    const hide = day.hide || [];
    for (const e of evs) {
      if (hide.includes(e.id)) continue;
      const had = day.items.find(x => x.id === e.id);
      if (!had) { day.items = insert(day.items, { k: 'ev', id: e.id, m: e.m, e: e.e, name: e.name, loc: e.loc || '' }, now); changed = true; }
      else if (had.m !== e.m || had.e !== e.e || (!had.own && had.name !== e.name)) { had.m = e.m; had.e = e.e; if (!had.own) had.name = e.name; changed = true; }
    }
    if (changed && neat) day.items = order(day.items); // (an event moved to another time)
    return changed;
  }

  // ---------- photos ----------
  const GAP = 40; // minutes without a photo that start a new group
  function km(a, b, c, d) {
    const r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
    return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
  }
  /** Photos (y, s: seconds after midnight, lat, lon) of one day -> groups taken together. */
  function groups(photos) {
    const out = [];
    for (const p of photos.slice().sort((a, b) => a.s - b.s)) {
      const g = out[out.length - 1], q = g && g[g.length - 1], gap = q ? (p.s - q.s) / 60 : 0;
      const far = q && p.lat != null && q.lat != null && gap > 15 && km(p.lat, p.lon, q.lat, q.lon) > 1.5;
      if (!g || gap > GAP || far) out.push([p]); else g.push(p);
    }
    return out;
  }
  const r4 = x => Math.round(x * 1e4) / 1e4; // (11 m: plenty for a pin)
  /** Adds photos to a day, each with its own spot (la, lo) if it says. Picked again, now with a place, one already there gets it too. Ones already there keep their place; new ones close in time to a group join it. Each gets its id (p.i). Returns how many are new. */
  function addPhotos(day, photos, uid) {
    const had = day.items.filter(x => x.k === 'ph').flatMap(x => x.ps), used = new Set(), now = new Set(), fresh = [];
    const same = f => { for (const p of photos) if (!p.i) { const q = had.find(h => h.s === p.s && !used.has(h) && f(h, p)); if (q) { used.add(q); p.i = q.i; if (p.z) q.z = p.z; if (p.lat != null && q.la == null) { q.la = r4(p.lat); q.lo = r4(p.lon); const g = groupOf(day.items, q.i); if (g.lat == null) { g.lat = p.lat; g.lon = p.lon; } } } } };
    same((h, p) => h.z && h.z === p.z); same(() => true);
    for (const p of photos) if (!p.i) { p.i = 'p' + uid(); fresh.push(p); }
    for (const g of groups(fresh)) {
      const m = Math.floor(g[0].s / 60), e = Math.floor(g[g.length - 1].s / 60), spot = g.find(p => p.lat != null), ps = g.map(p => { const o = { i: p.i, s: p.s, z: p.z || 0 }; if (p.v) o.v = p.v; if (p.lat != null) { o.la = r4(p.lat); o.lo = r4(p.lon); } return o; });
      const near = day.items.find(x => x.k === 'ph' && m <= x.e + GAP && e >= x.m - GAP &&
        !(spot && x.lat != null && km(spot.lat, spot.lon, x.lat, x.lon) > 1.5));
      if (near) { near.ps.push(...ps); fit(near); if (near.lat == null && spot) { near.lat = spot.lat; near.lon = spot.lon; } }
      else day.items = insert(day.items, { k: 'ph', id: 'ph' + uid(), m, e, ps, lat: spot ? spot.lat : null, lon: spot ? spot.lon : null, pl: '', name: '' }, now);
    }
    return fresh.length;
  }
  /**
   * Up to n pictures that show a day at a glance: first one from the moment with the most pictures (its middle one, a photo rather than
   * a video), then one from each other moment, spread over the day, then more from all of them. Always the same ones for the same day.
   */
  function highlights(day, n) {
    const G = ((day && day.items) || []).filter(x => x.k === 'ph' && x.ps.length).map(g => g.ps.slice()); if (!G.length) return [];
    const big = G.reduce((a, b) => b.length > a.length ? b : a), mid = l => l.slice().sort((a, b) => !!a.v - !!b.v || Math.abs(big.indexOf(a) - (big.length - 1) / 2) - Math.abs(big.indexOf(b) - (big.length - 1) / 2))[0], lead = mid(big), got = [lead];
    const spread = (l, k) => l.length <= k ? l : k < 2 ? [l[(l.length - 1) >> 1]].slice(0, k) : Array.from({ length: k }, (_, i) => l[Math.round(i * (l.length - 1) / (k - 1))]);
    const next = g => { let best = null, d = -1; g.forEach((p, i) => { if (got.includes(p)) return; const near = Math.min(...g.map((q, j) => got.includes(q) ? Math.abs(i - j) : 1e3)); if (near > d) { d = near; best = p; } }); return best; }; // (the one farthest from those already in)
    for (const g of spread(G.filter(x => x !== big), n - 1)) got.push(g[(g.length - 1) >> 1]);
    for (let more = 1; more && got.length < n;) { more = 0; for (const g of G) { const p = got.length < n && next(g); if (p) { got.push(p); more = 1; } } }
    return [lead, ...got.slice(1, n).sort((a, b) => a.s - b.s)];
  }
  /** When and where a photo was taken, from its own bytes (JPEG or HEIC: both hold an "Exif" block). null: it doesn't say. */
  function exif(u8) {
    const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), N = u8.length;
    for (let i = 0; i + 14 < N; i++) {
      if (u8[i] !== 69 || u8[i + 1] !== 120 || u8[i + 2] !== 105 || u8[i + 3] !== 102 || u8[i + 4] || u8[i + 5]) continue; // Exif\0\0
      const T = i + 6, le = u8[T] === 73 && u8[T + 1] === 73;
      if (!le && !(u8[T] === 77 && u8[T + 1] === 77)) continue;
      try {
        const u16 = o => v.getUint16(T + o, le), u32 = o => v.getUint32(T + o, le);
        if (u16(2) !== 42) continue;
        const dir = o => { const m = {}; for (let k = 0, n = u16(o); k < n; k++) { const e = o + 2 + k * 12; m[u16(e)] = { n: u32(e + 4), at: e + 8 }; } return m; };
        const str = t => { const o = t.n > 4 ? u32(t.at) : t.at; let s = ''; for (let k = 0; k < t.n; k++) { const c = u8[T + o + k]; if (!c) break; s += String.fromCharCode(c); } return s; };
        const deg = t => { const o = u32(t.at), r = k => u32(o + k * 8) / (u32(o + k * 8 + 4) || 1); return r(0) + r(1) / 60 + r(2) / 3600; };
        const a = dir(u32(4)), x = a[0x8769] ? dir(u32(a[0x8769].at)) : {}, g = a[0x8825] ? dir(u32(a[0x8825].at)) : {};
        const when = (x[0x9003] && str(x[0x9003])) || (x[0x9004] && str(x[0x9004])) || (a[0x132] && str(a[0x132])) || '';
        const m = when.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
        if (!m || m[1] === '0000') return null;
        const out = { date: m[1] + '-' + m[2] + '-' + m[3], sec: +m[4] * 3600 + +m[5] * 60 + +m[6], lat: null, lon: null }, turn = a[0x112] ? u16(a[0x112].at) : 1; if (turn > 1) out.turn = turn; // (held sideways or upside down)
        if (g[2] && g[4]) {
          const la = deg(g[2]) * (g[1] && str(g[1]) === 'S' ? -1 : 1), lo = deg(g[4]) * (g[3] && str(g[3]) === 'W' ? -1 : 1);
          if (isFinite(la) && isFinite(lo) && (la || lo)) { out.lat = +la.toFixed(5); out.lon = +lo.toFixed(5); }
        }
        return out;
      } catch (e) { /* cut short: keep looking */ }
    }
    return null;
  }

  /**
   * When, where and how long a video is, from its own notes (.mov, .mp4). Only its index is read, never the video itself:
   * read(from, to) gives bytes, size is the file's. null: it doesn't say when.
   */
  async function movie(read, size) {
    const box = (v, p, end) => { if (p + 8 > end) return null; let n = v.getUint32(p), h = 8; const t = String.fromCharCode(v.getUint8(p + 4), v.getUint8(p + 5), v.getUint8(p + 6), v.getUint8(p + 7)); if (n === 1 && p + 16 <= end) { n = v.getUint32(p + 8) * 4294967296 + v.getUint32(p + 12); h = 16; } return { t, n, h }; };
    const view = u => new DataView(u.buffer, u.byteOffset, u.byteLength); let at = 0, moov = null;
    for (let i = 0; i < 200 && at + 8 <= size; i++) { const v = view(await read(at, Math.min(size, at + 16))), b = box(v, 0, v.byteLength); if (!b || (b.n && b.n < 8)) return null; const n = b.n || size - at; if (b.t === 'moov') { if (n > 4e7) return null; moov = view(await read(at + b.h, at + n)); break; } at += n; }
    if (!moov) return null; const v = moov, txt = (p, n) => new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + p, n)), got = {}; let made = 0, len = 0;
    const each = (a, z, f) => { for (let p = a, i = 0; i < 500; i++) { const b = box(v, p, z); if (!b || b.n < b.h || p + b.n > z) return; f(b.t, p + b.h, p + b.n); p += b.n; } };
    const meta = (a, z) => { const keys = []; let l = null; if (v.getUint32(a) === 0) a += 4; each(a, z, (t, p, q) => { if (t === 'keys') { const n = v.getUint32(p + 4); for (let k = 0, o = p + 8; k < n && o + 8 <= q; k++) { const s = v.getUint32(o); if (s < 8) break; keys.push(txt(o + 8, s - 8)); o += s; } } else if (t === 'ilst') l = [p, q]; });
      if (l) for (let p = l[0]; p + 24 <= l[1];) { const n = v.getUint32(p), k = keys[v.getUint32(p + 4) - 1], d = v.getUint32(p + 8); if (n < 24 || p + n > l[1]) break; if (k) got[k.replace('com.apple.quicktime.', '')] = txt(p + 24, d - 16); p += n; } };
    const inside = (a, z) => each(a, z, (t, p, q) => { if (t === 'mvhd') { const w = v.getUint8(p) === 1; made = w ? v.getUint32(p + 4) * 4294967296 + v.getUint32(p + 8) : v.getUint32(p + 4); len = (w ? v.getUint32(p + 24) * 4294967296 + v.getUint32(p + 28) : v.getUint32(p + 16)) / (v.getUint32(p + (w ? 20 : 12)) || 1); } else if (t === 'meta') meta(p, q); else if (t === 'udta') inside(p, q); });
    try { inside(0, v.byteLength); } catch (e) { return null; }
    const m = (got.creationdate || '').match(/^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d):(\d\d)/), g = (got['location.ISO6709'] || '').match(/^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/), out = { len: Math.round(len * 10) / 10, lat: g ? +(+g[1]).toFixed(5) : null, lon: g ? +(+g[2]).toFixed(5) : null };
    if (m) return Object.assign(out, { date: m[1], sec: +m[2] * 3600 + +m[3] * 60 + +m[4] });
    const d = new Date((made - 2082844800) * 1000); if (!made || d.getFullYear() < 1990 || Math.abs(Date.now() - d) < 18e4) return null; // (made just now: that's when the phone packed it, not when it was filmed)
    return Object.assign(out, { date: ymd(d), sec: d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() });
  }
  /** A JPEG's width and height from its first bytes, without opening the picture. null: not a JPEG. */
  function jpegSize(u) {
    if (u[0] !== 255 || u[1] !== 216) return null;
    for (let i = 2; i + 9 < u.length;) { if (u[i] !== 255) { i++; continue; } const m = u[i + 1]; if (m === 255) { i++; continue; } if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { h: u[i + 5] * 256 + u[i + 6], w: u[i + 7] * 256 + u[i + 8] }; if (m === 1 || (m >= 0xD0 && m <= 0xD9)) { i += 2; continue; } i += 2 + u[i + 2] * 256 + u[i + 3]; }
    return null;
  }
  const isVideo = f => /^video\//.test(f.type || '') || /\.(mov|mp4|m4v)$/i.test(f.name || '');
  const fmtLen = s => { s = Math.max(1, Math.round(s)); return Math.floor(s / 60) + ':' + p2(s % 60); };
  /** "2 photos", "1 video", "2 photos, 1 video" */
  const count = ps => { const v = ps.filter(p => p.v).length, n = ps.length - v; return [n ? n + (n === 1 ? ' photo' : ' photos') : '', v ? v + (v === 1 ? ' video' : ' videos') : ''].filter(Boolean).join(', '); };

  // ---------- places, offline (app/places.txt: towns of 5,000 people and up, from GeoNames, sorted by latitude) ----------
  function readPlaces(text) {
    return text.split('\n').map(l => { const f = l.split('\t'); return { name: f[0], cc: f[1], st: f[2], lat: +f[3], lon: +f[4] }; }).filter(p => p.name);
  }
  function nearest(list, lat, lon) {
    let lo = 0, hi = list.length, best = null, bd = 1e9;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].lat < lat) lo = mid + 1; else hi = mid; }
    for (const step of [1, -1]) for (let i = step > 0 ? lo : lo - 1; i >= 0 && i < list.length; i += step) {
      if (Math.abs(list[i].lat - lat) * 111 > bd) break;
      const d = km(lat, lon, list[i].lat, list[i].lon);
      if (d < bd) { bd = d; best = list[i]; }
    }
    return best && { p: best, km: bd };
  }
  let region; try { region = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { region = null; }
  function placeName(list, lat, lon) {
    const r = nearest(list, lat, lon); if (!r) return '';
    const n = r.p.name + ', ' + (r.p.st || (region ? region.of(r.p.cc) : r.p.cc));
    return r.km <= 12 ? n : r.km <= 40 ? 'Near ' + n : Math.round(r.km * 0.6214) + ' miles from ' + n;
  }

  // ---------- your notes, in and out ----------
  const BUL = /^\s*(?:[-–—•*◦‣·]|\[[ xX]?\])\s+/;
  const clean = s => s.replace(BUL, '').trim();
  /** A pasted note ("Trip name", "Day 1", a heading, dashes) -> {name, days: [{n, title, lines}]}. */
  function parseNote(text) {
    const out = { name: '', days: [] }; let d = null;
    const rows = String(text || '').replace(/\r/g, '').replace(/[\u2028\u2029]/g, '\n').split('\n').map(s => s.replace(/\u00a0/g, ' ')).filter(s => s.trim());
    const anyDay = rows.some(r => /^\s*day\s+\d+\b/i.test(r));
    for (const r of rows) {
      const m = r.match(/^\s*day\s+(\d{1,3})\b\s*[:.,–—-]?\s*(.*)$/i);
      if (m) { d = { n: +m[1], title: m[2].trim(), lines: [] }; out.days.push(d); continue; }
      if (!d) {
        if (anyDay) { if (!out.name) out.name = clean(r); continue; }
        d = { n: null, title: '', lines: [] }; out.days.push(d);
      }
      if (!BUL.test(r) && anyDay && !d.title && !d.lines.length) d.title = r.trim();
      else d.lines.push(clean(r));
    }
    return out;
  }
  const label = i => i.k === 'ev' ? i.name : i.name || i.pl || (i.ps.length > 1 ? 'Photos' : i.ps[0].v ? 'Video' : 'Photo');
  function placesOf(day) {
    const s = []; for (const i of (day && day.items) || []) if (i.k === 'ph' && (i.name || i.pl)) { const n = i.name || i.pl; if (!s.includes(n)) s.push(n); }
    return s;
  }
  function placeLine(day) {
    if (!day) return ''; if (day.place) return day.place;
    const s = placesOf(day); if (!s.length) return (day.here && day.here.pl) || '';
    if (s.length === 1) return s[0];
    const a = s[0], b = s[s.length - 1].replace(/^Near /, 'near '), st = x => x.split(', ').pop();
    return (a.includes(', ') && st(a) === st(b) ? a.slice(0, a.lastIndexOf(', ')) : a) + ' to ' + b; // Orlando to Cape Canaveral, FL
  }
  const WX = [[0, 'clear'], [2, 'partly cloudy'], [3, 'cloudy'], [48, 'foggy'], [57, 'drizzle'], [67, 'rain'], [77, 'snow'], [82, 'showers'], [86, 'snow showers'], [99, 'thunderstorms']];
  const wxLine = w => w ? Math.round(w.hi) + '° ' + WX.find(x => w.code <= x[0])[1] : '';
  /** The whole trip as plain text, laid out like your notes. */
  function tripText(trip, days) {
    const out = [trip.name];
    for (const d of days) {
      if (!hasWords(d) && !(d.items || []).some(i => i.k !== 't')) continue;
      out.push('', 'Day ' + (daysBetween(trip.start, d.y) + 1) + (d.title ? ': ' + d.title : ''), [fmtDay(d.y, true), placeLine(d), wxLine(d.wx)].filter(Boolean).join(' · '));
      for (const i of d.items) {
        if (i.k === 't') lines(i.t).forEach(l => out.push('- ' + l));
        else out.push(fmtRange(i.m, i.k === 'ph' ? i.e : null) + '  ' + label(i));
      }
    }
    return out.join('\n');
  }

  // ---------- finding things ----------
  const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’'‘]/g, '');
  /** Every line, title, event and place that has all the words. */
  function search(trips, daysOf, q) {
    const words = fold(q).split(/\s+/).filter(Boolean), out = []; if (!words.length) return out;
    const hit = s => { const f = fold(s); return words.every(w => f.includes(w)); };
    for (const t of trips) for (const d of daysOf(t)) {
      const add = (text, line) => { if (hit(text)) out.push({ trip: t, y: d.y, text, line }); };
      if (d.title) add(d.title, 'title');
      if (d.place) add(d.place, 'place');
      for (const i of d.items) if (i.k === 't') lines(i.t).forEach(l => add(l, 'words')); else add(label(i) + (i.loc ? ', ' + i.loc : ''), i.id);
    }
    return out.sort((a, b) => a.y < b.y ? 1 : a.y > b.y ? -1 : 0);
  }
  // ---------- backup files: a plain .zip (nothing squeezed: photos already are), so it opens in Files too ----------
  let crcT; function crc(u8) { if (!crcT) { crcT = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c; } } let c = -1; for (let i = 0; i < u8.length; i++) c = crcT[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
  /** Collects files one at a time (add(name, bytes)), then done() gives the parts of the zip in order. */
  function zipper(hold) {
    const parts = [], dir = []; let at = 0; const enc = new TextEncoder(), keep = hold || (x => x);
    const rec = (n, f) => { const b = new Uint8Array(n), v = new DataView(b.buffer); f((o, x) => v.setUint16(o, x, true), (o, x) => v.setUint32(o, x, true)); return b; };
    return {
      add(name, u8) { const nm = enc.encode(name), c = crc(u8), z = u8.length, off = at; parts.push(rec(30, (a, b) => { b(0, 0x04034b50); a(4, 20); a(6, 0x800); a(12, 0x21); b(14, c); b(18, z); b(22, z); a(26, nm.length); }), nm, keep(u8)); at += 30 + nm.length + z;
        dir.push(rec(46, (a, b) => { b(0, 0x02014b50); a(4, 20); a(6, 20); a(8, 0x800); a(14, 0x21); b(16, c); b(20, z); b(24, z); a(28, nm.length); b(42, off); }), nm); },
      done() { const n = dir.length / 2, z = dir.reduce((s, x) => s + x.length, 0); return [...parts, ...dir, rec(22, (a, b) => { b(0, 0x06054b50); a(8, n); a(10, n); b(12, z); b(16, at); })]; }
    };
  }
  /** What's in a zip this app made: [{name, get()}], each read only when asked for. */
  async function unzip(blob) {
    const u = async (a, b) => new DataView(await blob.slice(a, b).arrayBuffer()), t = await u(Math.max(0, blob.size - 22), blob.size); if (t.byteLength < 22 || t.getUint32(0, true) !== 0x06054b50) throw new Error('Not a whole backup file.');
    const n = t.getUint16(10, true), z = t.getUint32(12, true), o = t.getUint32(16, true), d = await u(o, o + z), out = []; let p = 0;
    for (let i = 0; i < n; i++) { const len = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), skip = d.getUint16(p + 30, true) + d.getUint16(p + 32, true), off = d.getUint32(p + 42, true), sum = d.getUint32(p + 16, true), a = off + 30 + nl;
      out.push({ name: new TextDecoder().decode(new Uint8Array(d.buffer, d.byteOffset + p + 46, nl)), get: async () => { const b = new Uint8Array(await blob.slice(a, a + len).arrayBuffer()); if (b.length !== len || crc(b) !== sum) throw new Error('Part of the file is damaged.'); return b; } }); p += 46 + nl + skip; }
    return out;
  }
  /**
   * A day with hundreds of photos, small enough for one cell of the online copy: each box's photos as one short line of text (pz) instead of a list.
   * Only days that need it; unpack gives back exactly the same day.
   */
  const PACK = 45000, b36 = n => n == null ? '' : Math.round(n).toString(36), n36 = s => s === '' || s == null ? null : parseInt(s, 36);
  function pack(d) {
    if (JSON.stringify(d).length <= PACK) return d;
    return Object.assign({}, d, { items: d.items.map(g => { if (g.k !== 'ph' || g.ps.some(p => /[,;]/.test(p.i) || Object.keys(p).some(k => !['i', 's', 'z', 'v', 'la', 'lo'].includes(k)))) return g; const o = Object.assign({}, g, { pz: g.ps.map(p => [p.i, b36(p.s), b36(p.z), p.la == null ? '' : b36(p.la * 1e4), p.lo == null ? '' : b36(p.lo * 1e4), p.v == null ? '' : b36(p.v * 10)].join(',').replace(/,+$/, '')).join(';') }); delete o.ps; return o; }) });
  }
  function unpack(d) {
    if (!d || !Array.isArray(d.items) || !d.items.some(g => g.pz != null)) return d;
    return Object.assign({}, d, { items: d.items.map(g => { if (g.pz == null) return g; const o = Object.assign({}, g, { ps: g.pz.split(';').map(x => { const f = x.split(','), p = { i: f[0], s: n36(f[1]) }, z = n36(f[2]), la = n36(f[3]), lo = n36(f[4]), v = n36(f[5]); if (z != null) p.z = z; if (v != null) p.v = v / 10; if (la != null) p.la = la / 1e4; if (lo != null) p.lo = lo / 1e4; return p; }) }); delete o.pz; return o; }) });
  }
  /** Changed on two devices: the one written last wins, day by day. */
  const newer = (a, b) => !a ? b : !b ? a : (b.up || 0) > (a.up || 0) ? b : a;

  /**
   * The same day written on two copies of the app: the one changed last (or the one with words), plus whatever only the
   * other one has: its lines, title, photos and events. You may see a line twice, but nothing written is lost.
   */
  function merge(a, b) {
    const w = hasWords(a) === hasWords(b) ? newer(a, b) : hasWords(a) ? a : b, l = w === a ? b : a, copy = x => JSON.parse(JSON.stringify(x)), out = copy(w), extra = [];
    out.hide = [...new Set([...(w.hide || []), ...(l.hide || [])])]; if (!out.hide.length) delete out.hide;
    out.items = tidy(out.items.filter(i => i.k !== 'ev' || !(l.hide || []).includes(i.id)));
    const had = new Set(out.items.filter(i => i.k === 't').flatMap(i => lines(i.t))), key = p => p.z ? p.s + ':' + p.z : p.i, ps = new Set(out.items.filter(i => i.k === 'ph').flatMap(i => i.ps.flatMap(p => [p.i, key(p)])));
    if (l.title && l.title !== out.title) { if (!out.title) out.title = l.title; else if (!had.has(l.title)) extra.push(l.title); }
    const spots = new Map(); for (const i of upgrade(copy(l.items || []))) { if (i.lat != null) spots.set(i.id, i); if (i.k === 'ph') i.ps.forEach(p => { if (p.la != null) spots.set(p.i, p); }); }
    for (const i of out.items) { const g = spots.get(i.id); if (g && i.lat == null) { i.lat = g.lat; i.lon = g.lon; if (g.pl && !i.pl) i.pl = g.pl; } if (i.k === 'ph') i.ps.forEach(p => { const q = spots.get(p.i); if (q && p.la == null) { p.la = q.la; p.lo = q.lo; } }); } // (places filled in on only one of them)
    for (const i of upgrade(copy(l.items || []))) {
      if (i.k === 't') lines(i.t).forEach(x => { if (!had.has(x)) { had.add(x); extra.push(x); } });
      else if (i.k === 'ph') { i.ps = i.ps.filter(p => !ps.has(p.i) && !ps.has(key(p))); if (!i.ps.length) continue; const g = out.items.find(x => x.id === i.id); if (g) { g.ps.push(...i.ps); fit(g); } else out.items = insert(out.items, fit(i)); }
      else if (!out.items.some(x => x.id === i.id) && !(out.hide || []).includes(i.id)) out.items = insert(out.items, i);
    }
    if (extra.length) { const e = out.items[out.items.length - 1]; e.t = [e.t, ...extra].filter(s => s.trim()).join('\n'); }
    for (const k of ['place', 'here', 'wx', 'all']) if (out[k] == null && l[k] != null) out[k] = copy(l[k]);
    return out;
  }

  const api = { ymd, at, addDays, daysBetween, place, today, fmtTime, fmtRange, fmtDay, lines, hasWords, tidy, insert, inOrder, order, settle, asPlaced, remove, flat, moveTo, putAt, fit, groupOf, dropPhoto, movePhoto, upgrade, move, wanted, allDay, addEvents, km, groups, addPhotos, exif, movie, jpegSize, isVideo, fmtLen, count, highlights,
    readPlaces, nearest, placeName, clean, BUL, parseNote, label, placesOf, placeLine, wxLine, tripText, fold, search, zipper, unzip, newer, merge, pack, unpack };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof self !== 'undefined' ? self : this);
