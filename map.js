/* The map screen: the trip's story on a real map. story.js works out what goes where, mapstyle.js how the map looks; index.html calls show, hide, back, preview.
 * One map is made, once, and kept: phones allow only a few at a time. Uses the app's own C, V, act, go, small, PIC … from index.html. */
import { style, colors } from './mapstyle.js';
const S = Story, BASE = new URL('./', import.meta.url).href, box = document.getElementById('map'), q = s => box.querySelector(s), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wait = ms => new Promise(r => setTimeout(r, ms)), night = matchMedia('(prefers-color-scheme:dark)');
const MI = n => { const m = n * .6214; return m < 10 ? m.toFixed(m < 1 ? 1 : 0) + (Math.round(m) === 1 ? ' mile' : ' miles') : Math.round(m).toLocaleString('en-US') + ' miles'; };
const IC = { plane: svg('<path d="M21 15.5v-1.8l-7.5-4.6V4.2a1.5 1.5 0 0 0-3 0v4.9L3 13.7v1.8l7.5-2.2v4.6l-2 1.5v1.4l3.5-1 3.5 1v-1.4l-2-1.5v-4.6z" fill="currentColor" stroke="none"/>'), play: svg('<path d="M8 5.6v12.8c0 .9 1 1.4 1.7.9l9.2-6.4c.6-.4.6-1.4 0-1.8L9.7 4.7C9 4.2 8 4.700 8 5.600z" fill="currentColor" stroke="none"/>', 20), pause: svg('<path d="M8.500 5.500v13M15.500 5.500v13" stroke-width="3.600"/>', 24), prev: svg('<path d="M17.500 6v12L9 12zM6.500 6v12" fill="currentColor"/>', 24), next: svg('<path d="M6.500 6v12L15 12zM17.500 6v12" fill="currentColor"/>', 24), pen: svg('<path d="m5 19 1-4L16.500 4.500l3 3L9 18z"/>'), stack: svg('<rect x="3" y="8" width="13" height="13" rx="3"/><path d="M8 4h10a3 3 0 0 1 3 3v9" />', 11) };

let L = null, map = null, MAPS = null, T = null, sl = [], way = [], pn = [], lev = [], own = [], cur = 0, SIG = '', PS = new Map(), DB = null, on = false, play = null, pick = null, snap = null, noMap = '', DAYON = '', FIRST = new Map();

// ---------- the map's squares: from this device if they're here, else fetched once and kept ----------
const TILES = 'https://tiles.openfreemap.org/planet/latest/', KEEP = 5000, ask = new Map(); let store1 = null, put = 0, missed = 0;
const shelf = () => store1 || (store1 = typeof caches === 'undefined' ? Promise.resolve(null) : caches.open('qdmap-1').catch(() => null));
async function square(k, sig) {
  const c = await shelf(), u = TILES + k + '.pbf', had = c && await c.match(u); if (had) return had.arrayBuffer(); if (ask.has(k)) try { return (await ask.get(k)).slice(0); } catch (e) { if (sig && sig.aborted) throw e; } // (each gets a copy of its own: the map uses its up. If the other one was called off, this one asks itself)
  const p = (async () => { const r = await fetch(u, { signal: sig, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (r.status === 404) return new ArrayBuffer(0); if (!r.ok) throw new Error('map ' + r.status); const b = r.status === 204 ? new ArrayBuffer(0) : await r.arrayBuffer(); if (c) { c.put(u, new Response(b.slice(0), { headers: { 'Content-Length': String(b.byteLength) } })).catch(() => {}); if (++put % 200 === 0) trim(c); } return b; })();
  ask.set(k, p); try { return (await p).slice(0); } finally { if (ask.get(k) === p) ask.delete(k); }
}
/** The oldest go when there are too many. */
async function trim(c) { try { const k = await c.keys(); for (const r of k.slice(0, Math.max(0, k.length - KEEP))) await c.delete(r); } catch (e) { /* next time */ } }

/** The map, made the first time it's needed. */
function make() {
  return MAPS || (MAPS = (async () => {
    L = await import('./lib/maplibre-gl.mjs'); L.addProtocol('qmap', async (p, ac) => { try { return { data: await square(p.url.slice(7), ac.signal) }; } catch (e) { if (!ac.signal.aborted) missed++; throw e; } });
    map = new L.Map({ container: q('.mc'), style: style(night.matches, BASE, lines()), center: [0, 25], zoom: .8, minZoom: .2, maxZoom: 18.4, maxPitch: 68, attributionControl: false, fadeDuration: 160, maxTileCacheSize: 160, dragRotate: true, pitchWithRotate: true });
    map.on('error', e => { if (navigator.onLine === false) flat(1); else if (e && e.error && !/abort|map \d|fetch|load failed|network/i.test(String(e.error.message || e.error))) console.warn(e.error); });
    let last = 0, due = 0; const later = () => { const t = performance.now(); clearTimeout(due); if (t - last > 90) { last = t; pins(); } else due = setTimeout(() => { last = performance.now(); pins(); }, 95); }; map.on('move', later); map.on('moveend', later); map.on('resize', later);
    map.on('dragstart', e => { if (e.originalEvent) box.classList.add('free'); }); map.on('move', () => { if (pick) under(); });
    night.addEventListener('change', () => { map.setStyle(style(night.matches, BASE, lines()), { diff: false }); map.once('style.load', () => { clearPins(); if (on) { cards(); mark(); pins(); } }); });
    addEventListener('online', () => { flat(0); try { map.refreshTiles('omt'); } catch (e) { /* not drawn yet */ } });
    map.on('style.load', arrow); await new Promise(r => map.once('style.load', r)); noMap = ''; return map;
  })().catch(e => { MAPS = null; noMap = 'The map can’t be drawn on this device.'; ready(1); if (on) say(noMap); throw e; }));
}
/** It's drawn: it fades in, and the small picture that stood in for it goes. */
function ready(no) { if (!no && on) box.classList.add('ready'); box.querySelectorAll('.wait').forEach(e => { if (CALM.matches || !on) return e.remove(); e.classList.remove('wait'); e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).onfinish = () => e.remove(); }); }
/** The arrowheads that sit along the line, pointing the way you went: one in each day's color. */
function arrow() { for (let n = 1; n <= 12; n++) head(S.dayColor(n, night.matches)); }
function head(col) {
  const c = colors(night.matches), e = document.createElement('canvas'), g = e.getContext('2d'); e.width = e.height = 48; g.translate(24, 24); g.beginPath(); g.moveTo(15, 0); g.lineTo(-10, -13); g.lineTo(-4.5, 0); g.lineTo(-10, 13); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = c.case; g.stroke(); g.fillStyle = col; g.fill(); g.lineWidth = 2; g.strokeStyle = col; g.stroke();
  if (!map.hasImage('way' + col)) map.addImage('way' + col, g.getImageData(0, 0, 48, 48), { pixelRatio: 2.4 });
}
/** With no signal and nothing kept, the plain outlines of land and sea stay at every zoom. */
function flat(yes) { if (map && map.getLayer('ocean')) map.setPaintProperty('ocean', 'fill-opacity', yes ? 1 : ['interpolate', ['linear'], ['zoom'], 5, 1, 6.5, 0]); }
const lines = () => ({ type: 'FeatureCollection', features: way.map(l => ({ type: 'Feature', properties: { i: l.i, fly: l.fly ? 1 : 0, c: tint(sl[l.i]) }, geometry: { type: 'LineString', coordinates: l.c } })) });
const tint = s => S.dayColor(s && s.n || 1, night.matches), INK = () => night.matches ? '#06182c' : '#fff', dress = (e, s) => { e.style.setProperty('--d', tint(s)); e.style.setProperty('--ink', INK()); };
const say = s => { const e = q('.mnote'); e.textContent = s; e.hidden = !s; };

// ---------- what's in it ----------
let GEO = store.get('geo', {}), ASKED = []; const GV = 2; if (GEO.v !== GV) GEO = { v: GV, at: {} };
/** A place for a few words: known from before at once, else looked up in the lists on the phone (no signal needed), and the page follows. */
const known = (t, near) => { const k = t.slice(0, 160); if (k in GEO.at) { const g = GEO.at[k]; return g ? { at: [g[0], g[1]], name: g[2] } : null; } if (!ASKED.some(a => a[0] === k)) ASKED.push([k, near]); return null; };
const book = () => DB || (DB = Promise.all(['places.txt', 'geo/airports.txt'].map(f => fetch(BASE + f).then(r => { if (!r.ok) throw 0; return r.text(); }))).then(([a, b]) => S.places(a, b)).catch(e => { DB = null; throw e; }));
async function resolve() { const l = ASKED; if (!l.length) return; try { const P = await book(); ASKED = ASKED.filter(a => !l.includes(a)); for (const [k, near] of l) { const f = S.find(P, k, near); GEO.at[k] = f ? [+f.at[0].toFixed(5), +f.at[1].toFixed(5), f.name] : 0; } store.set('geo', GEO); if (T && (on || snap)) { if (noting()) LATE = 1; else load(T); } } catch (e) { /* when there's signal */ } }
/** Reads the trip again. Says whether anything on the map changed. */
const sigOf = (t, days) => JSON.stringify([t.id, t.start, t.name, days.map(d => [d.y, d.title, d.place, d.here, d.items]), GEO.at]);
function load(t) {
  const days = daysOf(t), sig = sigOf(t, days); T = t; if (sig === SIG) return false; const key = sl[cur] && sl[cur].key, same = SIG.startsWith('["' + t.id + '"'); SIG = sig; ASKED = [];
  sl = S.slides(t, days, known); way = S.route(sl); pn = S.pins(sl); lev = S.groups(pn, 74); own = []; FIRST = new Map(); pn.forEach((p, k) => { if (!FIRST.has(p.i)) FIRST.set(p.i, k); }); PS = new Map(sl.flatMap(s => s.ps || []).map(p => [p.i, p])); cur = same ? Math.max(0, sl.findIndex(s => s.key === key)) : 0;
  if (map && map.getSource('way')) { map.getSource('way').setData(lines()); clearPins(); } if (on) { cards(); mark(); pins(); } resolve(); return true;
}
/** Which group each pin is in at this zoom. */
const owner = z => own[z] || (own[z] = (() => { const o = new Int32Array(pn.length); lev[z].forEach((c, k) => S.leaves(c).forEach(i => { o[i] = k; })); return o; })());

// ---------- pictures as pins: groups that split as you come closer ----------
const PINS = new Map(); let ZW = 0;
const clearPins = soft => { PINS.forEach(p => { if (!soft || CALM.matches) return p.m.remove(); p.e.firstChild.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: .8 }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).onfinish = () => p.m.remove(); }); PINS.clear(); };
function pins() {
  if (!map || !lev.length || !(on || snap)) return; if (play || pick) return clearPins(1); const zoom = map.getZoom(), z = clamp(Math.floor(zoom + .1), 0, S.TOP), W = box.clientWidth, H = box.clientHeight, c = S.merc(map.getCenter().toArray()), px = 512 * 2 ** zoom, far = Math.max(W, H) * (map.getPitch() > 35 ? 1.7 : 1) / px; let l = lev[z];
  if (zoom > 2.5) l = l.filter(k => { let dx = Math.abs(k.x - c[0]); dx = Math.min(dx, 1 - dx); return dx < far && Math.abs(k.y - c[1]) < far; });
  if (l.length > 90) l = l.map(k => [Math.hypot(k.x - c[0], k.y - c[1]) - (k.n > 1 ? .2 / px * Math.min(400, k.n) : 0), k]).sort((a, b) => a[0] - b[0]).slice(0, 90).map(x => x[1]);
  const now = new Set(l.map(k => k.id)), was = ZW, calm = CALM.matches || was === z || snap; ZW = z; const at = k => S.unmerc([k.x, k.y]), spot = a => map.project(a);
  for (const [id, p] of PINS) if (!now.has(id)) { PINS.delete(id); const to = lev[z][owner(z)[p.c.top]]; if (calm || !to || !now.has(to.id)) { p.m.remove(); continue; } const a = spot(at(p.c)), b = spot(at(to)); p.e.style.zIndex = 0; p.e.firstChild.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (b.x - a.x) + 'px,' + (b.y - a.y) + 'px) scale(.7)', opacity: 0 }], { duration: 190, easing: EASE, fill: 'forwards' }).onfinish = () => p.m.remove(); }
  for (const k of l) { if (PINS.has(k.id)) continue; const p = pin(k); PINS.set(k.id, p); p.m.setLngLat(at(k)).addTo(map); if (calm) { if (was === z && !CALM.matches && !snap) p.e.firstChild.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: EASE }); continue; } const o = lev[was] && lev[was][owner(was)[k.top]], a = spot(at(k)), b = o ? spot(at(o)) : a; p.e.firstChild.animate([{ transform: 'translate(' + (b.x - a.x) + 'px,' + (b.y - a.y) + 'px) scale(.7)', opacity: o ? .3 : 0 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: EASE }); }
  lit();
}
function pin(c) {
  const it = pn[c.top], e = document.createElement('button'), p = it.p, s = sl[it.i]; e.className = 'pin' + (p ? '' : ' dot') + (c.n > 1 ? ' many' : ''); const name = p ? (c.n > 1 ? c.n + ' photos and videos' : p.v ? 'Video' : 'Photo') + (s.name ? ', ' + s.name : '') : s.name; e.setAttribute('aria-label', name);
  e.innerHTML = '<span class="pi">' + (p ? '<span class="pf" data-p="' + p.i + '"><span></span></span>' + (p.v && c.n === 1 ? '<i class="pv">' + I.play + '</i>' : '') + (c.n > 1 ? '<i class="pc">' + IC.stack + (c.n > 999 ? Math.round(c.n / 100) / 10 + 'k' : c.n) + '</i>' : '') : '') + '<i class="no" hidden></i><i class="pt" hidden></i></span>'; if (p) face(e.querySelector('.pf')); e.style.zIndex = p ? 2 + Math.min(40, c.n) : 1;
  e.onclick = x => { x.stopPropagation(); tap(c); }; return { c, e, name, m: new L.Marker({ element: e, anchor: 'center', opacityWhenCovered: '0', subpixelPositioning: true }) };
}
/** Puts a photo's small picture into its frame (<… data-p><span>). */
async function face(e) { const id = e.dataset.p, p = PS.get(id); if (!e.firstChild || e.firstChild.firstChild) return; let u = PIC.get(id); const late = !u; if (!u && p) { u = await small(p); if (u && !PIC.has(id)) PIC.set(id, u); } if (e.firstChild.firstChild) return; if (!u) { if (!FRESH.has(id)) e.firstChild.innerHTML = I.photo; return; } const i = new Image(); i.alt = ''; if (late) i.className = 'in'; i.src = u; i.decoding = 'async'; e.firstChild.replaceChildren(i); }
const holds = (c, k) => c.n === 1 ? c.top === k : (c.all || (c.all = new Set(S.leaves(c)))).has(k), inside = c => c.sl || (c.sl = new Set(S.leaves(c).map(k => pn[k].i)));
/** What the pins say about the order. The frame has the day's color (a group over several days: all of theirs, and no number). Each day's places count 1, 2, 3 (a group over some of them says "1–3"; when one place falls
 *  apart into several pins, its first has the number). In a day the other days are faint, and up close each has its time. The moment you're at stands out. */
function lit() {
  const s = sl[cur], all = !s || s.k === 'sum', near = map && map.getZoom() >= 13.2;
  PINS.forEach(p => {
    const l = [...inside(p.c)], here = all ? l : l.filter(i => sl[i].y === s.y), days = [...new Set((here.length ? here : l).map(i => sl[i].n))].sort((a, b) => a - b), y = !all && l.includes(cur), no = days.length > 1 ? '' : S.ranges(here.filter(i => sl[i].no && holds(p.c, FIRST.get(i))).map(i => sl[i].no)), one = !all && near && l.length === 1 && here.length === 1 ? sl[l[0]] : null, t = one && !(one.spot) ? C.fmtTime(one.k === 'ph' ? pn[S.leaves(p.c)[0]].p.s / 60 : one.m) : '', key = [y, no, t, !all && !here.length, days].join('|');
    if (p.key === key) return; p.key = key; p.e.classList.toggle('on', y); p.e.classList.toggle('dim', !all && !here.length); p.e.classList.toggle('timed', !!t); const a = p.e.querySelector('.no'), b = p.e.querySelector('.pt'); a.hidden = !no; a.textContent = no; b.hidden = !t; b.textContent = t; dress(p.e, { n: days[0] }); if (days.length > 1) { const q = days.slice(0, 12), w = 360 / q.length; p.e.style.setProperty('--f', 'conic-gradient(' + q.map((n, k) => S.dayColor(n, night.matches) + ' ' + k * w + 'deg ' + (k + 1) * w + 'deg').join(',') + ')'); } else p.e.style.removeProperty('--f');
    p.e.setAttribute('aria-label', ['Day ' + S.ranges(days), no && 'place ' + no, t, p.name].filter(Boolean).join(', '));
  });
}
/** A picture opens. A group opens up on the map when its pictures are in different spots, else all of them open. */
function tap(c) {
  const l = S.leaves(c), its = l.map(k => pn[k]), z = c.kids ? S.splits(lev, c) : 99; if (!pn[c.top].p) return choose(pn[c.top].i);
  if (c.kids && z <= 17 && map.getZoom() < 17) { const same = its.every(x => x.i === its[0].i); if (same) choose(its[0].i, 'pin'); return fly(its.map(x => x.at), { max: Math.max(z + .4, map.getZoom() + 1), min: map.getZoom() + .8, pitch: map.getPitch() }); }
  choose(pn[c.top].i, 'pin'); const days = new Map(daysOf(T).map(d => [d.y, d])); openView(pn[c.top].p.i, its.filter(x => x.p).map(x => { const s = sl[x.i], d = days.get(s.y); return { p: x.p, i: d.items.find(i => i.id === s.id) }; }), 'pin');
}

// ---------- the camera ----------
/** The part of the screen that's free: under the buttons, over the cards. */
function free() { const b = grown(() => q('.mb').getBoundingClientRect()), h = box.clientHeight, top = parseFloat(getComputedStyle(q('.mtop')).height) || 64; return snap ? { top: 30, bottom: 26, left: 20, right: 20 } : { top, bottom: clamp(h - b.top + 10, 60, h * .62), left: 18, right: 18 }; }
/** The middle of some spots. A trip across the world is seen from further south (or north), so the way there bends over the globe as a flight does. */
function wide(pts) { const r = S.reach(pts); if (!r || r.deg < 14) return r; const at = [r.at[0], r.at[1] * mix(1, .5, clamp((r.deg - 14) / 26, 0, 1))]; return { at, deg: Math.max(...pts.map(p => S.km(at, p))) / 111.2 }; }
/** Where to look so that all these spots are in sight. */
function look(pts, o) {
  o = o || {}; const r = wide(pts); if (!r) return null; const p = o.room || free(), R = Math.max(50, Math.min(box.clientWidth - p.left - p.right, box.clientHeight - p.top - p.bottom) / 2 - 34), cos = Math.max(.15, Math.cos(r.at[1] * Math.PI / 180)), a = Math.min(r.deg, 78) * Math.PI / 180, z = clamp(Math.log2(2 * Math.PI * R * cos / (512 * Math.sin(Math.max(a, 1e-6)))) - (r.deg > 40 ? .1 : 0), o.min || .3, o.max || 14.6);
  return { center: r.at, zoom: z, pitch: o.pitch != null ? o.pitch : z > 12.5 ? 42 : z > 9.5 ? 25 : 0, bearing: o.bearing || 0, padding: p };
}
function fly(pts, o) {
  const v = look(pts, o); if (!v || !map) return; FOL = null; box.classList.remove('free'); if (CALM.matches || (o && o.now)) return map.jumpTo(v); const c = map.getCenter().toArray(), d = S.km(c, v.center), dz = Math.abs(map.getZoom() - v.zoom);
  if (d < 1.5 && dz < 2.5) map.easeTo({ ...v, duration: 450, easing: t => 1 - (1 - t) ** 3 }); else map.flyTo({ ...v, curve: 1.35, duration: clamp(500 + 300 * Math.log10(1 + d) + dz * 40, 600, 1700) });
}
const everywhere = () => sl.flatMap(s => s.pts);
function whole(now) { const p = everywhere(); if (p.length) fly(p, { max: 13, pitch: 0, now }); else if (map) map.jumpTo({ center: T && T.start ? [-30, 28] : [0, 25], zoom: 1, pitch: 0, bearing: 0, padding: free() }); }
/** The spots a moment is about. A day's own card, or a moment without a place, is about that whole day. */
const about = s => s.k === 'sum' ? everywhere() : s.pts.length ? s.pts : sl.filter(x => x.y === s.y).flatMap(x => x.pts), upto = s => s.k === 'sum' ? { max: 13, pitch: 0 } : s.pts.length ? null : { max: 14 };
/** Goes to a moment. how: 'rail' (you swiped there), 'pin' (you touched it: the map stays), 'day' (the whole day in sight). */
function choose(i, how) {
  i = clamp(i, 0, sl.length - 1); const was = cur; cur = i; const s = sl[i]; DAYON = how === 'day' ? s.y : ''; STAYS = how === 'pin'; if (how === 'day' || (s.k === 'sum' && how !== 'rail')) shut(); if (was !== i && noting()) document.activeElement.blur(); opened(); mark(); lit(); if (how !== 'rail') { FOL = null; railTo(i); } faces(); if (!map || how === 'pin' || (how === 'rail' && !CALM.matches)) return;
  if (s.k === 'sum') return whole(); const pts = how === 'day' ? sl.filter(x => x.y === s.y).flatMap(x => x.pts) : about(s); if (pts.length) fly(pts, how === 'day' ? { max: 14 } : upto(s)); nextOnes();
}
/** The line up to here in full (or only that day's, when you chose a day), the rest faint; the day's number lit. */
function mark() {
  if (map && map.getLayer('way-done')) { const l = DAYON && !play ? sl.flatMap((s, i) => s.y === DAYON ? [i] : []) : null, f = l && l.length ? ['all', ['>=', ['get', 'i'], l[0]], ['<=', ['get', 'i'], l[l.length - 1]]] : ['<=', ['get', 'i'], play ? play.done : cur && sl[cur] ? cur : 1e6]; ['way-done', 'way-case', 'way-to'].forEach(l => map.setFilter(l, f)); if (!play) ['leg', 'leg-case'].forEach(l => trace(l, 0)); map.setFilter('spots', ['<', ['get', 'i'], play ? play.done + 1 : -1]); }
  const s = sl[cur], b = q('.mdays'); if (!b || !s) return; b.querySelectorAll('[data-n]').forEach(e => { if (s.y ? e.dataset.n === s.y : e.dataset.n === '') { if (!e.hasAttribute('aria-current')) { e.setAttribute('aria-current', 'date'); b.scrollTo({ left: e.offsetLeft - b.clientWidth / 2 + 24, behavior: CALM.matches ? 'instant' : 'smooth' }); } } else e.removeAttribute('aria-current'); });
}

// ---------- the cards ----------
const dayName = s => 'Day ' + s.n, when = s => dayName(s) + (s.k === 'day' ? (/day, /.test(s.name) ? '' : ' · ' + C.fmtDay(s.y)) : s.spot ? '' : ' · ' + C.fmtRange(s.m, s.k === 'ph' ? s.e : null)), title = s => s.name || (s.spot ? 'Place' : s.k === 'ph' ? C.count(s.ps) : dayName(s));
function numbersLine() { const n = S.numbers(sl, way), p = [(n.days = span(T).length) + (n.days === 1 ? ' day' : ' days'), n.km > .5 ? MI(n.km) : '', n.photos ? n.photos.toLocaleString('en-US') + (n.photos === 1 ? ' photo' : ' photos') : '', n.videos ? n.videos + (n.videos === 1 ? ' video' : ' videos') : ''].filter(Boolean); return { n, line: p.join(' · ') }; }
function card(s, i) {
  if (s.k === 'sum') { const { n, line } = numbersLine(); return '<article class="mcard sum" data-i="0"><div class="mt"><b>' + esc(T.name) + '</b><small>' + line + '</small>' + (n.lost ? '<button class="mlost" data-a="maplost">' + (n.lost === 1 ? '1 moment has no place' : n.lost + ' moments have no place') + '</button>' : '') + '</div></article>'; }
  const lead = s.ps.length ? C.highlights({ items: [{ k: 'ph', ps: s.ps }] }, 1)[0] : null;
  const no = s.no ? '<i class="no">' + s.no + '</i>' : ''; return '<article class="mcard" style="--d:' + tint(s) + ';--ink:' + INK() + '" data-i="' + i + '">' + (lead ? '<button class="mpic" data-a="mapsee" data-p="' + lead.i + '" aria-label="' + C.count(s.ps) + '"><span></span>' + (s.ps.length > 1 ? '<i class="pc">' + IC.stack + s.ps.length + '</i>' : lead.v ? '<i class="pv">' + I.play + '</i>' : '') + no + '</button>' : '<span class="mico">' + no + (s.k === 'day' ? IC.pen : s.spot ? I.pin : /flight|✈|airport/i.test(s.name + (s.guess || '')) ? IC.plane : I.cal) + '</span>') +
    '<button class="mt" data-a="mapopen" aria-expanded="false"><small>' + when(s) + '</small><b>' + esc(title(s)) + '</b>' + '<span class="mw">' + esc(s.lines.join(' · ')) + '</span></button><div class="mmore"></div>' + (!s.at && s.k !== 'day' ? '<button class="btn madd" data-a="mapplace" aria-label="Add its place">' + I.pin + 'Place</button>' : '') + '</article>';
}
function cards() {
  const ys = [...new Set(sl.filter(s => s.y).map(s => s.y))]; q('.mdays').innerHTML = (sl.length > 1 ? '<button class="mgo" data-a="mapplay" aria-label="Play the trip">' + IC.play + 'Play</button>' : '') + '<button data-a="mapday" data-n="" aria-label="The whole trip">All</button>' + ys.map(y => { const n = C.daysBetween(T.start, y) + 1; return '<button data-a="mapday" class="md" style="--d:' + tint({ n }) + ';--ink:' + INK() + '" data-n="' + y + '" aria-label="Day ' + n + ', ' + C.fmtDay(y, true) + '">' + n + '</button>'; }).join('');
  const o = q('.mcard.open .mbody'), y = o ? o.scrollTop : 0; q('.mrail').innerHTML = sl.map(card).join(''); railTo(cur, 1); faces(); opened(); if (y && q('.mcard.open .mbody')) q('.mcard.open .mbody').scrollTop = y;
}
/** Only the cards near the one you're at load their pictures. */
function faces() { const r = q('.mrail').children; for (let k = Math.max(0, cur - 4); k <= Math.min(r.length - 1, cur + 4); k++) r[k].querySelectorAll(':scope>[data-p]').forEach(face); }
let GOAL = null, GOALT = 0, HELD = 0, FOL = null, STEP = 0, STAYS = false, ROLL = 0, RESTT = 0; const rail = () => q('.mrail'), place = () => { const r = rail(), c = r.children; if (c.length < 2) return 0; const x = clamp(r.scrollLeft / (c[1].offsetLeft - c[0].offsetLeft), 0, c.length - 1), n = Math.round(x); return Math.abs(x - n) < .004 ? n : x; }; // (which card is in the middle: 2.5 is halfway from the third to the fourth)
function railTo(i, now) { const r = rail(), c = r.children; if (!c[i]) return; const x = c.length > 1 ? i * (c[1].offsetLeft - c[0].offsetLeft) : 0; if (Math.abs(r.scrollLeft - x) < 2) return; GOAL = i; GOALT = performance.now() + (now ? 120 : 1600); r.scrollTo({ left: x, behavior: now || CALM.matches || Math.abs(r.scrollLeft - x) > 2400 ? 'instant' : 'smooth' }); }
/**
 * The map goes with the cards, as far as your finger does (owner, 2026-12-25: "there is a delay when going to the next one, so you have to wait for the zoom"). Until v0.9.0 it waited for the cards to rest and then flew for 0.7 to 2.6 seconds.
 * FOL: {c: how far it is, in cards; from: {i, v} the view it had when you began, in place of card i's own; way: the path between two cards}. It's a blink behind (45 ms), and a flight across the world takes a second at least.
 * Not while the app itself moves the cards (GOAL), nor when you've put your finger on the map meanwhile (HELD).
 */
function swiped() {
  if (!on || play || pick) return; ROLL = performance.now(); clearTimeout(RESTT); RESTT = setTimeout(rested, 260); const x = place(); if (GOAL != null) { if (Math.abs(x - GOAL) < .02 || performance.now() > GOALT) GOAL = null; else return; }
  const was = cur, i = Math.round(x), go = map && !HELD && !CALM.matches; if (go && !FOL && Math.abs(x - was) > .02) { FOL = { hand: STAYS || box.classList.contains('free'), c: clamp(was, x - 1, x + 1), from: { i: was, v: seen() }, views: new Map(), room: free(), t: 0, key: '', way: null }; box.classList.remove('free'); if (Math.abs(was - x) > 1) FOL.from.i = FOL.c = x > was ? Math.ceil(x) - 1 : Math.floor(x) + 1; }
  if (i !== was) choose(i, 'rail'); if (FOL) { FOL.moved = performance.now(); if (!STEP) STEP = requestAnimationFrame(step); }
}
const seen = () => ({ center: map.getCenter().toArray(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), padding: { ...map.getPadding() } });
/** Something wanted to draw the cards anew while they were moving: now it may. */
const rolling = () => performance.now() - ROLL < 240;
function rested() { if (!LATE || !on || noting()) return; const x = place(); if (rolling() || Math.abs(x - Math.round(x)) > .02) { RESTT = setTimeout(rested, 260); return; } LATE = 0; show(T); }
/** The view at card i. One with no place at all keeps the one before it. */
function view(i) { const F = FOL; if (F.from && F.from.i === i) return F.from.v; let v = F.views.get(i); if (!v) { let k = i, s = sl[k], p = about(s); while (!p.length && k > 0) { s = sl[--k]; p = about(s); } v = look(p, { ...upto(s), room: F.room }) || seen(); F.views.set(i, v); } return v; }
function step(now) {
  STEP = 0; const F = FOL; if (!F) return; if (!on || play || pick || !map) { FOL = null; return; } const x = place(), dt = clamp(now - (F.t || now - 16), 1, 200); F.t = now;
  if (Math.abs(x - F.c) > 1.25) { const n = x > F.c ? Math.ceil(x) - 1 : Math.floor(x) + 1; F.from = { i: n, v: seen() }; F.c = n; F.key = ''; } // (several cards behind: straight to where you are now)
  const d = x - F.c, was = F.c; if (d) { const lo = d > 0 ? Math.floor(F.c) : Math.ceil(F.c) - 1, key = lo + (F.from ? '+' + F.from.i : ''); if (F.key !== key) { F.key = key; F.lo = lo; F.way = S.path(view(lo), view(lo + 1), Math.max(box.clientWidth, box.clientHeight)); } const most = dt / 1000 * 13 / Math.max(F.way.S, .5); F.c = Math.abs(d) < .001 ? x : F.c + clamp(d * (1 - Math.exp(-dt / 45)), -most, most); F.c = clamp(F.c, F.lo, F.lo + 1); }
  if (F.c !== was) { map.jumpTo(F.way.at(F.c - F.lo)); if (F.from && Math.abs(F.c - F.from.i) >= 1) F.from = null; }
  if (F.c === x && now - F.moved > 160) { if (Math.abs(x - Math.round(x)) < .02) { const s = sl[cur], p = F.from && !F.hand ? about(s) : [], v = look(p, { ...upto(s), room: F.room }), a = v && map.project(v.center), b = v && map.project(map.getCenter()); FOL = null; if (v && (Math.hypot(a.x - b.x, a.y - b.y) > 10 || Math.abs(map.getZoom() - v.zoom) > .08)) fly(p, upto(s)); nextOnes(); } return; } // (back at the card you came from, and the map was still on its way to it when you began: on it goes)
   STEP = requestAnimationFrame(step); // (a finger that rests halfway: it goes on with the next movement)
}
/** The map around the cards next to this one is fetched meanwhile, so it's there when you get to it: the four squares in the middle. */
let NEXTT = 0; const HAVE = new Set();
function nextOnes() { clearTimeout(NEXTT); NEXTT = setTimeout(() => { if (!on || play || pick || FOL || navigator.onLine === false) return; for (const s of [sl[cur + 1], sl[cur - 1]]) { const v = s && s.pts.length && look(s.pts); if (!v) continue; const z = clamp(Math.floor(v.zoom), 3, 14), [x, y] = S.merc(v.center).map(n => n * 2 ** z - .5); for (const a of [0, 1]) for (const b of [0, 1]) { const k = [z, Math.floor(x) + a, Math.floor(y) + b].join('/'); if (!HAVE.has(k)) { HAVE.add(k); square(k).catch(() => HAVE.delete(k)); } } } }, 350); }
/**
 * Opened up: every word and every picture of a moment. All cards are open then, and all as tall (--tall), so going to the next one changes nothing but the place: until v0.9.1 only one was open, and it fell shut halfway through the swipe
 * (owner, 2026-12-25: "When swiping in this expanded screen, it never goes to where you expect it. Bugs out"). A swipe sideways is always for the next card, wherever on the card it begins: what's inside only scrolls up and down. Never put
 * something that scrolls sideways in here again, and no overscroll-behavior: contain for x: the iPhone keeps the swipe inside then. The cards near the one you're at have it all ready (fill).
 */
const tall = () => box.classList.contains('wide'), watch = e => { if (!SEE) SEE = new IntersectionObserver(l => l.forEach(x => { if (x.isIntersecting) { SEE.unobserve(x.target); face(x.target); } }), { root: rail(), rootMargin: '300px', scrollMargin: '300px' }); SEE.observe(e); }; let SEE = null;
function fill(k) {
  const e = rail().children[k], m = e && e.querySelector('.mmore'), s = sl[k]; if (!m || m.firstChild) return;
  m.innerHTML = '<div class="mbody">' + notes(s) + (s.ps.length > 1 ? '<div class="mpics">' + s.ps.map(p => '<button class="mpic" data-a="mapsee" data-p="' + p.i + '" aria-label="' + (p.v ? 'Video' : 'Photo') + ', ' + C.fmtTime(p.s / 60) + '"><span></span>' + (p.v ? '<i class="pv">' + I.play + '</i>' : '') + '</button>').join('') + '</div>' : '') +
    '</div><div class="macts"><button class="btn" data-a="mapread">Open ' + dayName(s) + '</button>' + (s.k === 'day' ? '' : (s.at ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(mapUrl({ k: s.k, u: s.u, g: s.g, name: s.name, loc: s.loc, lat: s.at[1], lon: s.at[0] })) + '">Google Maps</a>' : '') + '<button class="btn" data-a="mapplace" aria-label="' + (s.at ? 'Change its place' : 'Add its place') + '">Place</button>') + '</div>';
  m.querySelectorAll('[data-p]').forEach((x, n) => { if (n < 15) face(x); else watch(x); });
}
/** The one you're at is the open one; the next ones are ready. */
function opened() { const c = rail().children, w = tall(); if (w) for (const k of [cur, cur + 1, cur - 1, cur + 2, cur - 2]) fill(k); for (const e of c) { const o = w && e === c[cur], m = e.querySelector('.mmore'); if (m) m.inert = !o; if (e.classList.contains('open') !== o) { e.classList.toggle('open', o); const b = e.querySelector('button.mt'); if (b) b.setAttribute('aria-expanded', o); } } }
const beside3 = () => [cur - 1, cur, cur + 1].map(k => rail().children[k]).filter(Boolean);
function open() { const s = sl[cur]; if (tall()) { shut(); return s.pts.length ? fly(s.pts) : undefined; } const l = beside3(), h = l.map(e => e.offsetHeight); box.classList.add('wide'); opened(); l.forEach((e, k) => grow(e, h[k])); if (map && s.pts.length) fly(s.pts); }
function shut() { if (!tall()) return; if (noting()) document.activeElement.blur(); const l = beside3(), h = l.map(e => e.offsetHeight); box.classList.remove('wide'); opened(); rail().querySelectorAll('.mmore').forEach(m => { m.innerHTML = ''; }); l.forEach((e, k) => grow(e, h[k])); }
/** Cards grow and shrink. grown: measures as if they were done with that (the map was framed for a closed card when one opened, with the place under the buttons). */
let GROWS = []; const grow = (e, h) => { if (CALM.matches || e.offsetHeight === h) return; const a = e.animate([{ height: h + 'px' }, { height: e.offsetHeight + 'px' }], { duration: 220, easing: EASE }); GROWS.push(a); a.onfinish = a.oncancel = () => { GROWS = GROWS.filter(x => x !== a); }; };
function grown(f) { const l = GROWS, t = l.map(a => a.currentTime); l.forEach(a => { a.currentTime = 219.9; }); try { return f(); } finally { l.forEach((a, k) => { a.currentTime = t[k]; }); } }

// ---------- writing on the map ----------
/**
 * An opened card's words are the same as on the day's page, a line per dash, and written right there (owner, 2026-12-25: "I also want to be able to add and edit notes in this screen"). Every letter is saved at once, into the
 * words under that card. While you write nothing redraws the cards (LATE: something wanted to), and the card sits on the keyboard.
 */
let LATE = 0; const noting = () => { const a = document.activeElement; return !!(a && a.matches && a.matches('#map .mnotes textarea')); };
const notes = s => { const v = s.lines.join('\n'); return '<div class="gap mnotes' + (v ? '' : ' none') + '"><div class="mir" aria-hidden="true">' + mirror(v) + '</div><textarea rows="1" autocapitalize="sentences" placeholder="Notes" aria-label="Notes">' + esc(v) + '</textarea></div>'; };
function wrote(x) {
  const g = x.parentNode, e = x.closest('.mcard'), s = e && sl[+e.dataset.i]; if (!s || !s.y) return; g.firstChild.innerHTML = mirror(x.value); g.classList.toggle('none', !x.value.trim()); s.lines = C.lines(x.value); e.querySelector('.mw').textContent = s.lines.join(' · ');
  const d = daysOf(T).find(d => d.y === s.y) || { y: s.y, title: '', items: C.tidy([]) }, k = s.id ? d.items.findIndex(i => i.id === s.id) : -1; if (s.id && k < 0) return; d.items[k + 1].t = s.lines.join('\n'); saveDay(T, d);
}
/** Up on the keyboard, and never higher than what's left of the screen. */
function raise() { const v = window.visualViewport, w = noting(), up = w && v ? Math.max(0, Math.round(box.clientHeight - v.height - v.offsetTop)) : 0, m = q('.mb'); box.classList.toggle('noting', w); m.style.transform = up > 40 ? 'translateY(' + -(up - (m.querySelector('.mleg').offsetHeight + parseFloat(getComputedStyle(m).paddingBottom) - 4)) + 'px)' : ''; box.style.setProperty('--most', w && v ? Math.max(210, Math.round(v.height - (up > 40 ? 90 : 210))) + 'px' : ''); }
function writing() {
  box.addEventListener('input', e => { if (e.target.closest('.mnotes')) wrote(e.target); }); box.addEventListener('focusin', e => { if (e.target.closest('.mnotes')) raise(); });
  box.addEventListener('focusout', e => { if (!e.target.closest('.mnotes')) return; const l = C.lines(e.target.value).join('\n'); if (l !== e.target.value) { e.target.value = l; wrote(e.target); } setTimeout(() => { raise(); if (noting()) return; if (LATE) { LATE = 0; if (on) show(T); } else SIG = sigOf(T, daysOf(T)); }, 0); });
  box.addEventListener('paste', e => { if (!e.target.closest || !e.target.closest('.mnotes')) return; const s = (e.clipboardData || {}).getData ? e.clipboardData.getData('text/plain') : ''; if (!s) return; e.preventDefault(); putLines(e.target, s); });
  box.addEventListener('click', e => { const x = e.target.matches('.mcard.open .mbody') && e.target.querySelector('textarea'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } const c = tall() && e.target.closest('.mcard:not(.open)'); if (c && !e.target.closest('[data-a]')) choose(+c.dataset.i); }); // (below the words is for writing too, as on the day's page; what shows of the next card only takes you there)
  if (window.visualViewport) for (const n of ['resize', 'scroll']) visualViewport.addEventListener(n, () => { if (noting() || box.classList.contains('noting')) raise(); });
}

// ---------- the film: the whole trip by itself ----------
const STOP = {}, ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, part = (t, a, b) => ease(clamp((t - a) / (b - a), 0, 1)), mix = (a, b, t) => a + (b - a) * t, near = (lon, to) => lon - 360 * Math.round((lon - to) / 360);
/** Draws a leg's line up to t (0 to 1). */
function trace(id, t) { const c = colors(night.matches), col = id === 'leg' ? play ? tint(sl[play.to]) : c.acc : c.case; if (!map.getLayer(id)) return; map.setPaintProperty(id, 'line-gradient', t <= 0 ? ['step', ['line-progress'], 'rgba(0,0,0,0)', .5, 'rgba(0,0,0,0)'] : t >= 1 ? ['step', ['line-progress'], col, .5, col] : ['step', ['line-progress'], col, clamp(t, .0001, .9999), 'rgba(0,0,0,0)']); }
/** Runs f(0 to 1) for ms, at the screen's pace. Pausing holds it; a skip ends it at once. */
function run(P, ms, f) { return new Promise((ok, no) => { let t = 0, last = 0; const step = now => { if (play !== P) return no(STOP); if (P.go != null) return no(STOP); if (last && !P.hold) t += Math.min(60, now - last); last = now; const x = CALM.matches && f ? 1 : Math.min(1, t / ms); if (f && !P.hold) f(x); if (t >= ms) ok(); else requestAnimationFrame(step); }; requestAnimationFrame(step); }); }
const stageView = pts => { const H = box.clientHeight, r = S.reach(pts); if (!r) return null; const R = Math.min(box.clientWidth * .36, H * .2), cos = Math.max(.15, Math.cos(r.at[1] * Math.PI / 180)), z = clamp(Math.log2(2 * Math.PI * R * cos / (512 * Math.sin(Math.max(Math.min(r.deg, 80) * Math.PI / 180, 1e-6)))), .6, 15.2); return { at: r.at, z, r: r.deg }; };
async function start() {
  if (play || sl.length < 2) return; shut(); try { await make(); } catch (e) { return; } const st = S.film(sl, 30), P = play = { st, n: -1, done: 0, hold: false, go: null, urls: [], bear: 0, cut: 1 }; if (!st.length) { play = null; return; }
  box.classList.add('playing'); q('.mplay').getAnimations().forEach(a => a.cancel()); q('.mbig').hidden = true; q('.mframe').replaceChildren(); q('.mplay').hidden = false; $('nav').inert = true; document.querySelector('nav').classList.add('gone'); clearPins(1); map.stop(); map.dragPan.disable(); map.scrollZoom.disable(); map.touchZoomRotate.disable(); map.doubleClickZoom.disable(); map.keyboard.disable(); hold(false);
  const len = st.reduce((a, i) => a + dwell(sl[i]) + 1500, 0); P.cut = clamp(150e3 / len, .62, 1); const ds = [...new Set(st.map(i => sl[i].y))]; P.ds = ds; q('.mprog').innerHTML = ds.map(() => '<i><u></u></i>').join('');
  map.getSource('spots').setData({ type: 'FeatureCollection', features: sl.flatMap((s, i) => s.at ? [{ type: 'Feature', properties: { i, c: tint(s) }, geometry: { type: 'Point', coordinates: s.at } }] : []) }); try { P.lock = await navigator.wakeLock.request('screen'); } catch (e) { /* fine without */ }
  if (play !== P) return; mark(); reel(P);
}
const wordsOf = s => s.lines.join(' ').split(/\s+/).filter(Boolean).length, shots = s => { const n = Math.min(5, s.ps.length); return n ? C.highlights({ items: [{ k: 'ph', ps: s.ps }] }, n) : []; };
const dwell = s => Math.max(s.ps.length ? Math.min(5, s.ps.length) * 1500 + 500 : 1500, wordsOf(s) ? Math.min(7500, 1300 + wordsOf(s) * 260) : 0);
async function reel(P) {
  const first = P.n < 0;
  try {
    if (first) { // the title, over the whole trip
      const v = look(everywhere(), { max: 12, pitch: 0 }) || { center: [0, 25], zoom: 1 }; P.v = { at: v.center, z: clamp(v.zoom, 1.1, 3.2), p: 0 }; map.jumpTo({ center: P.v.at, zoom: P.v.z - .25, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } }); P.pad = 0; caption({ big: T.name, small: C.fmtDay(sl[1].y) + ' to ' + C.fmtDay(sl[sl.length - 1].y) }, 1); ahead(P, 0); const c0 = P.v.at;
      await run(P, 2600, t => map.jumpTo({ center: [c0[0] - 14 * (1 - t), c0[1]], zoom: P.v.z - .25 + .25 * t })); caption(null); await run(P, 220);
    }
    for (let k = P.n + 1; k < P.st.length; k++) { P.n = k; const s = sl[P.st[k]]; dress(q('.mplay'), s); progress(P, 0); ahead(P, k + 1); await travel(P, P.last == null ? 0 : P.last, P.st[k]); if (s.at) await landed(P); P.last = P.st[k]; P.done = P.st[k]; mark(); await scene(P, s); }
    // the end: everything, with the numbers
    P.n = P.st.length; progress(P, 1); P.done = 1e6; mark(); const v = look(everywhere(), { max: 12.5, pitch: 0 }); if (v) { map.easeTo({ ...v, padding: { top: 0, bottom: 90, left: 0, right: 0 }, duration: CALM.matches ? 0 : 2600 }); await run(P, 2300); } caption({ big: T.name, small: numbersLine().line }, 1, '<div class="macts"><button class="btn main" data-a="mapagain">Play again</button><button class="btn" data-a="mapstop">Done</button></div>'); P.over = 1; q('.mplay').classList.add('ctl');
  } catch (e) {
    if (e !== STOP) { console.warn(e); return end(); } if (play !== P || P.go == null) return; // skipped to another moment: straight there
    const k = clamp(P.go, 0, P.st.length); P.go = null; P.n = k - 1; P.last = k ? P.st[k - 1] : null; P.done = P.last || 0; P.quick = 1; P.over = 0; q('.mbig').getAnimations().forEach(a => a.cancel()); q('.mbig').hidden = true; q('.mhead').hidden = true; caption(null); mark(); trace('leg', 0); trace('leg-case', 0); reel(P);
  }
}
/** The next stops' part of the map and pictures come in before they're needed. */
function ahead(P, k) { for (const i of P.st.slice(k, k + 2)) { const s = sl[i]; if (s.at && navigator.onLine !== false) { const v = stageView(s.pts), z = Math.min(14, Math.floor(v.z)), n = 2 ** z, [x, y] = S.merc(v.at), X = Math.floor(x * n), Y = Math.floor(y * n); [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => square(z + '/' + (X + a + n) % n + '/' + (Y + b)).catch(() => {})); } shots(s).slice(0, 2).forEach(p => picture(P, p)); } }
/** A moment for the streets to come in, if they aren't there yet. */
async function landed(P) { for (let k = 0; k < 7 && !map.areTilesLoaded() && navigator.onLine !== false; k++) await run(P, 150); }
/** From one moment to the next along the way: far ones lift off, cross the globe and come down again. */
async function travel(P, a, b) {
  const s = sl[b], to = s.at ? stageView(s.pts) : null, H = box.clientHeight, pad = { top: H * .26, bottom: 0, left: 0, right: 0 }, head = q('.mhead'); if (!to) { if (P.pad) return; P.pad = 1; return run(P, 500, t => map.setPadding({ ...pad, top: pad.top * ease(t) })); }
  const legs = way.filter(l => l.i > a && l.i <= b), c = legs.flatMap((l, k) => k ? l.c.slice(1) : l.c), quick = P.quick; P.quick = 0; const from = { at: map.getCenter().toArray(), z: map.getZoom(), p: map.getPitch(), b: map.getBearing(), pad: P.pad ? pad.top : 0 }; P.pad = 1; P.bear = -(P.bear || 7); const pitch = to.z > 12 ? 52 : to.z > 8 ? 35 : 10;
  if (quick || CALM.matches || !c.length || (P.last == null && !legs.length)) { const lon = near(to.at[0], from.at[0]), d = S.km(from.at, to.at), ms = quick ? 500 : clamp(900 + 500 * Math.log10(1 + d), 900, 2600), dip = Math.max(0, Math.min(from.z, to.z) - Math.max(1.4, 9.5 - Math.log2(1 + d / 40))); if (quick || CALM.matches) { map.jumpTo({ center: to.at, zoom: to.z, pitch, bearing: P.bear / 2, padding: pad }); return CALM.matches ? undefined : run(P, 120); }
    return run(P, ms, t => { const e = ease(t); map.jumpTo({ center: [mix(from.at[0], lon, e), mix(from.at[1], to.at[1], e)], zoom: mix(from.z, to.z, e) - dip * Math.sin(Math.PI * e) * .7, pitch: mix(from.p, pitch, e), bearing: mix(from.b, P.bear / 2, e), padding: { ...pad, top: mix(from.pad, pad.top, e) } }); }); }
  const w = S.walker(c), air = legs.some(l => l.fly), r = S.reach([...c.filter((_, k) => k % Math.ceil(c.length / 40) === 0), c[c.length - 1]]), all = stageView([c[0], ...c.filter((_, k) => k % Math.ceil(c.length / 40) === 0), c[c.length - 1]]), zm = Math.min(from.z, to.z, Math.max(air ? 1.5 : 2, all.z - (air ? .1 : .25))), deep = Math.min(from.z, to.z) - zm > .8, ms = clamp(deep ? 1900 + 520 * Math.log10(1 + w.km) + (air ? 900 : 0) : 1000 + 420 * Math.log10(1 + w.km), 1000, 5200) * (air ? 1 : P.cut);
  P.to = b; map.getSource('leg').setData({ type: 'Feature', properties: { fly: air ? 1 : 0, i: b }, geometry: { type: 'LineString', coordinates: c } }); trace('leg', 0); trace('leg-case', 0); head.hidden = false; head.classList.toggle('air', air); head.innerHTML = air ? IC.plane : '';
  const cx = near(from.at[0], c[0][0]), tx = near(to.at[0], c[c.length - 1][0]);
  await run(P, ms, t => { const u = deep ? part(t, .16, .84) : ease(t), g = w.at(u), a1 = deep ? part(t, 0, .22) : part(t, 0, .4), b1 = deep ? part(t, .72, 1) : part(t, .5, 1), z = deep ? from.z + (zm - from.z) * part(t, 0, .42) + (to.z - zm) * part(t, .58, 1) : mix(from.z, to.z, ease(t)), lon = mix(mix(cx, g.p[0], a1), tx, b1), lat = mix(mix(from.at[1], g.p[1], a1), to.at[1], b1), flatten = deep && zm < 8 ? Math.sin(Math.PI * ease(t)) : 0;
    const pc = mix(from.p, pitch, ease(t)) * (1 - flatten) + (air ? 12 : 0) * flatten; map.jumpTo({ center: [lon, clamp(lat, -84, 84)], zoom: z, pitch: pc, bearing: mix(from.b, P.bear / 2, ease(t)), padding: { ...pad, top: mix(from.pad, pad.top, ease(t)) } }); trace('leg', u); trace('leg-case', u);
    const xy = map.project(g.p), h = air ? turned(w, u) : 0; head.style.transform = 'translate(' + xy.x + 'px,' + xy.y + 'px) rotate(' + h + 'deg) scale(' + clamp(Math.min(t, 1 - t) * 12, 0, 1) + ')'; }); head.hidden = true;
}
/** Which way the plane points on the screen. */
const turned = (w, u) => { const a = map.project(w.at(Math.max(0, u - .01)).p), b = map.project(w.at(Math.min(1, u + .01)).p); return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 90; };
async function picture(P, p) { const had = P.pics = P.pics || new Map(); if (had.has(p.i)) return had.get(p.i); const w = (async () => { const f = (!p.v && FRESH.get(p.i)) || await pGet('f:' + p.i); let u = f ? URL.createObjectURL(f instanceof Blob ? f : new Blob([f], { type: 'image/jpeg' })) : PIC.get(p.i) || await small(p); if (!u) return null; if (f) P.urls.push(u); const i = new Image(); i.alt = ''; i.src = u; try { await i.decode(); } catch (e) { return null; } let m = null; if (p.v) { const v = await pGet('m:' + p.i); if (v && v.fr && v.fr.length) m = { ms: v.ms, im: (await Promise.all(v.fr.map(async b => { const x = new Image(), y = URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })); P.urls.push(y); x.src = y; try { await x.decode(); return x; } catch (e) { return null; } }))).filter(Boolean) }; } return { i, m }; })(); had.set(p.i, w); return w; }
/** A stop: the words come up, and the pictures grow out of their spot one after another. */
async function scene(P, s) {
  const big = q('.mbig'), fr = q('.mframe'), ps = shots(s), ms = dwell(s) * P.cut, l = []; caption({ small: when(s), big: title(s), lines: s.lines }); const b0 = map.getBearing(), drift = t => { if (!CALM.matches) map.setBearing(b0 + P.bear * t); progress(P, t); }; big.classList.toggle('lost', !s.at); // (one with no place: its pictures just float there)
  for (const p of ps) { const x = await Promise.race([picture(P, p), wait(700).then(() => null)]); if (x) l.push(x); if (play !== P || P.go != null) throw STOP; } if (!l.length) return run(P, ms, drift);
  let k = -1, canvas = null; const show = n => { k = n; const { i, m } = l[n], W = i.naturalWidth, H = i.naturalHeight, r = clamp(W / H, .66, 1.6), mw = Math.min(box.clientWidth * .74, 420), mh = Math.min(box.clientHeight * .43, 460), w = Math.min(mw, mh * r); let e = i; canvas = null; if (m && m.im.length && !CALM.matches) { e = document.createElement('canvas'); e.width = m.im[0].naturalWidth; e.height = m.im[0].naturalHeight; canvas = { g: e.getContext('2d'), m, t: 0 }; canvas.g.drawImage(m.im[0], 0, 0); }
    const f = document.createElement('div'); f.append(e); fr.style.width = w + 'px'; fr.style.height = w / r + 'px'; const old = [...fr.children]; fr.append(f); if (!CALM.matches) { if (old.length) f.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease' }); e.animate([{ scale: 1 }, { scale: 1.07 }], { duration: 5000, fill: 'forwards' }); } setTimeout(() => old.forEach(x => x.remove()), 340); };
  fr.replaceChildren(); show(0); big.hidden = false; big.getAnimations().forEach(a => a.cancel()); if (!CALM.matches) big.animate([{ transform: 'scale(.08)', opacity: 0 }, { opacity: 1, offset: .35 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.2,1.25,.35,1)' });
  await run(P, ms, t => { const n = Math.min(l.length - 1, Math.floor(t * l.length)); if (n !== k) show(n); if (canvas) { const j = Math.floor(performance.now() / canvas.m.ms) % canvas.m.im.length; if (j !== canvas.t) { canvas.t = j; canvas.g.drawImage(canvas.m.im[j], 0, 0); } } drift(t); });
  caption(null); if (!CALM.matches) big.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.08)', opacity: 0 }], { duration: 240, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }); await run(P, 200); big.hidden = true;
}
function caption(o, mid, more) { const e = q('.mcap'); if (!o) { e.classList.remove('on'); return; } e.className = 'mcap' + (mid ? ' mid' : ''); e.innerHTML = '<small>' + esc(o.small || '') + '</small><b>' + esc(o.big || '') + '</b>' + (o.lines && o.lines.length ? '<p>' + o.lines.slice(0, 5).map((l, k) => '<span style="animation-delay:' + (.25 + k * .3) + 's">' + esc(l) + '</span>').join('') + '</p>' : '') + (more || ''); void e.offsetWidth; e.classList.add('on'); }
function progress(P, t) { const k = Math.min(P.n, P.st.length - 1), y = sl[P.st[k]].y, d = P.ds.indexOf(y), of = P.st.filter(i => sl[i].y === y), j = of.indexOf(P.st[k]); q('.mprog').querySelectorAll('u').forEach((u, n) => { u.style.transform = 'scaleX(' + (n < d ? 1 : n > d ? 0 : (j + t) / of.length) + ')'; }); }
function hold(y) { if (!play || play.over) return; play.hold = y; q('.mplay').classList.toggle('ctl', y); q('[data-a=maphold]').innerHTML = y ? IC.play.replace(/20/g, '26') : IC.pause; q('[data-a=maphold]').setAttribute('aria-label', y ? 'Go on' : 'Pause'); }
/** To the moment before or after. */
function skip(d) { const P = play; if (!P) return; P.go = clamp(Math.min(P.n, P.st.length) + d, 0, P.st.length); if (P.hold) hold(false); if (P.over) { P.over = 0; const k = P.go; P.go = null; P.n = k - 1; P.last = k ? P.st[k - 1] : null; P.done = P.last || 0; P.quick = 1; caption(null); q('.mplay').classList.remove('ctl'); mark(); reel(P); } }
function end() {
  const P = play; if (!P) return; play = null; if (P.lock) P.lock.release().catch(() => {}); box.classList.remove('playing'); const m = q('.mplay'), off = () => { if (play) return; m.hidden = true; m.getAnimations().forEach(a => a.cancel()); q('.mbig').hidden = true; q('.mframe').replaceChildren(); }; m.classList.remove('ctl'); q('.mhead').hidden = true; caption(null); if (CALM.matches) off(); else m.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).onfinish = off; $('nav').inert = false; document.querySelector('nav').classList.remove('gone'); map.dragPan.enable(); map.scrollZoom.enable(); map.touchZoomRotate.enable(); map.doubleClickZoom.enable(); map.keyboard.enable(); setTimeout(() => P.urls.forEach(u => URL.revokeObjectURL(u)), 500);
  const i = P.over || P.n < 0 ? 0 : P.st[Math.min(P.n, P.st.length - 1)]; cur = -1; choose(i); railTo(i, 1); pins();
}

// ---------- putting a moment on the map ----------
const lost = () => sl.filter(s => (s.k === 'ph' || s.k === 'ev') && !s.at);
function picker(key) {
  const s = sl.find(x => x.key === key); if (!s) return goBack(); if (!pick || pick.key !== key) { const more = !!pick || !q('.mpick').hidden; pick = { key, s }; shut(); clearPins(1); box.classList.add('picking'); const e = q('.mpick'), left = lost(), same = left.filter(x => x.y === s.y && x !== s).length, lead = s.ps.length ? C.highlights({ items: [{ k: 'ph', ps: s.ps }] }, 4) : [];
    e.innerHTML = '<div class="mwho">' + (lead.length ? '<span class="mst">' + lead.map(p => '<span class="mpic" data-p="' + p.i + '"><span></span></span>').join('') + '</span>' : '<span class="mico">' + I.cal + '</span>') + '<span class="mt"><small>' + when(s) + '</small><b>' + esc(title(s)) + '</b></span></div><div class="msug"></div><div class="macts"><button class="btn main" data-a="mapset">Set place</button>' + (same && !s.at ? '<button class="btn" data-a="mapsetall">All of ' + dayName(s) + '</button>' : '') + (left.length > 1 && !s.at ? '<button class="btn" data-a="mapskip">Skip</button>' : '') + '</div>'; e.hidden = false; if (more && !CALM.matches) e.querySelector('.mwho').animate([{ opacity: 0, transform: 'translateX(34px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE }); document.documentElement.style.setProperty('--ph', e.offsetHeight + 'px'); e.querySelectorAll('[data-p]').forEach(face); q('.mfind').hidden = false; q('.mfind input').value = ''; found([]); q('.mbull').hidden = false; pick.name = ''; suggest(s);
    make().then(() => { if (!pick || pick.key !== key) return; const n = s.at || s.near; map.stop(); if (n) aimAt(n, s.at ? 15 : 12); else map.jumpTo({ center: [0, 25], zoom: 1, pitch: 0, bearing: 0, padding: spare() }); under(); }, () => {}); }
}
const spare = () => ({ top: 64, bottom: q('.mpick').offsetHeight, left: 0, right: 0 }), aimAt = (p, z) => { const v = { center: p, zoom: z, pitch: 0, bearing: 0, padding: spare() }; if (CALM.matches) map.jumpTo(v); else map.flyTo({ ...v, duration: 900 }); };
function unpick() { if (!pick) return; pick = null; if (on) { bye(q('.mpick'), [{ transform: 'none' }, { transform: 'translateY(100%)' }], 180); bye(q('.mfind'), [{ opacity: 1 }, { opacity: 0 }], 140); bye(q('.mbull'), [{ opacity: 1 }, { opacity: 0 }], 140); } box.classList.remove('picking'); q('.mpick').hidden = q('.mfind').hidden = q('.mbull').hidden = true; q('.mfind input').blur(); found([]); }
/** The name of what's under the pin, from the towns on the phone. */
let UT = 0; function under() { clearTimeout(UT); const e = q('.mbull b'); if (pick.name && pick.at && S.km(pick.at, map.getCenter().wrap().toArray()) < .15) { e.textContent = pick.name; return; } UT = setTimeout(async () => { const l = await towns(); if (!pick || !l.length) return; const c = map.getCenter().wrap(); e.textContent = map.getZoom() < 6 ? '' : C.placeName(l, c.lat, c.lng); }, 120); }
/** Likely ones: the stop before and after, and places named in the words around it. */
async function suggest(s) {
  const out = [], add = (at, name) => { if (at && name && !out.some(o => o.name === name || S.km(o.at, at) < .3)) out.push({ at, name }); }, i = sl.indexOf(s), nm = x => x.guess || x.name; for (let d = 1; d < 8 && out.length < 3; d++) { const a = sl[i - d], b = sl[i + d]; if (a && a.at) add(a.at, nm(a)); if (b && b.at) add(b.at, nm(b)); }
  const draw = () => { if (pick && pick.s === s) { pick.sug = out; q('.msug').innerHTML = out.slice(0, 6).map((o, k) => '<button class="btn" data-a="mapsug" data-k="' + k + '">' + esc(o.name) + '</button>').join(''); } }; draw();
  try { const P = await book(), t = [s.name, ...s.lines, ...sl.filter(x => x.y === s.y).flatMap(x => [x.name, ...x.lines])].join('\n'); for (const m of t.matchAll(/\b(?:[A-Z][\p{L}’'-]+(?: [A-Z][\p{L}’'-]+){0,2}|[A-Z]{3})\b/gu)) { const f = S.find(P, m[0], s.near); if (f) add(f.at, f.name); if (out.length > 6) break; } draw(); } catch (e) { /* the ones we have */ }
}
let FT = 0, FN = 0; const found = l => { q('.mres').innerHTML = l.map((o, k) => '<button class="row" data-a="mapfound" data-k="' + k + '"><span><b>' + esc(o.name) + '</b>' + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</span></button>').join(''); q('.mres').hidden = !l.length; if (pick) pick.res = l; };
/** Search: towns and airports from the phone as you type; streets, hotels and sights from Photon when there's signal. */
function search(v) {
  clearTimeout(FT); const n = ++FN; v = v.trim(); if (v.length < 2) return found([]); const c = map ? map.getCenter().wrap().toArray() : null, near = pick && pick.s.near || (map && map.getZoom() > 5 ? c : null); let here = [];
  book().then(P => { if (n !== FN) return; here = S.search(P, v, near, 4); found(here); }, () => {}); if (navigator.onLine === false || v.length < 3) return;
  FT = setTimeout(async () => { try { const l = await lookup(v, near, 6); if (n !== FN || !pick) return; found([...here, ...l.filter(o => !here.some(h => h.name.split(',')[0] === o.name && S.km(o.at, h.at) < 8))].slice(0, 9)); /* (added below: what's already there doesn't move under your finger) */ } catch (e) { /* the phone's own list is there */ } }, 260);
}
const go2 = o => { pick.at = o.at; pick.name = o.name; pick.hit = o; q('.mfind input').blur(); found([]); q('.mfind input').value = ''; aimAt(o.at, o.k === 'town' ? 12.5 : 15.5); under(); };
async function setPlace(all) {
  const s = pick.s, c = map.getCenter().wrap(), lat = +c.lat.toFixed(5), lon = +c.lng.toFixed(5), l = await towns(), town = l.length ? C.placeName(l, lat, lon) : '', near1 = pick.name && S.km(pick.at, [lon, lat]) < .15, pl = near1 ? pick.name : town, ids = new Set(all ? lost().filter(x => x.y === s.y).map(x => x.id) : [s.id]), was = JSON.stringify(getDay(T, s.y).items.filter(i => ids.has(i.id)));
  const hit = near1 && !all && pick.hit && pick.hit.sub != null ? pick.hit : null; // (a restaurant, a hotel, a sight: the box is at that exact place)
  const d = getDay(T, s.y); for (const i of d.items) if (ids.has(i.id)) { i.lat = lat; i.lon = lon; if (hit && i.k === 'ph') { i.g = i.own = 1; i.name = hit.name; i.loc = hit.sub; delete i.u; delete i.q; } if (i.k === 'ph') { i.ps.forEach(p => { delete p.la; delete p.lo; }); if (!i.own) i.pl = pl; } } saveDay(T, d); const y = s.y, t = T; load(T); const next = all || !s.at ? lost().find(x => !pick.skipped || !pick.skipped.includes(x.key)) : null, sk = pick.skipped;
  toast((ids.size > 1 ? ids.size + ' moments are' : 'It’s') + ' on the map.', 0, 5000, [['Undo', () => { const e = getDay(t, y), o = JSON.parse(was); e.items = e.items.map(i => o.find(x => x.id === i.id) || i); saveDay(t, e); load(t); if (on) whole(); }]]);
  if (next && next.key !== s.key) { pick = null; go({ s: 'map', t: T.id, pick: next.key }, 'swap'); if (pick) pick.skipped = sk; } else { cur = Math.max(0, sl.findIndex(x => x.key === s.key)); BACK = 1; goBack(); }
}
let BACK = 0, WIDE = false, LEFT = ''; // (LEFT: the trip and moment the map was left at; coming back to that one, it's still just as it was)

// ---------- keeping the trip's map on the phone ----------
/** Only when you ask, at most 3,000 squares and 50 MB, four at a time: what the map's makers allow. */
let KEEPS = null; async function keepMap() {
  if (KEEPS) return; const pts = everywhere(); if (!pts.length) return toast('Nothing is on the map yet.'); const c = await shelf(); if (!c) return toast('This browser can’t keep the map.'); KEEPS = 1; const l = S.squares(pts, 2900), had = new Set((await c.keys()).map(r => r.url)), todo = l.map(k => k.join('/')).filter(k => !had.has(TILES + k + '.pbf')); let n = 0, size = 0, bad = 0; const tell = () => toast('Keeping the map: ' + Math.round(n / Math.max(1, todo.length) * 100) + '%', 1); tell();
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length > n && size < 48e6 && bad < 20) { const k = todo[n++]; try { size += (await square(k)).byteLength; } catch (e) { bad++; } if (n % 12 === 0) tell(); } })); KEEPS = null; toast(bad >= 20 ? 'The signal went. What came in is kept; try again later for the rest.' : 'The map around your places is on this phone now.', 0, 5000);
}

// ---------- a picture of the map, for the trip's page ----------
/** sig: what's on it. Made out of sight when the trip changed, then kept ('s:' + trip). */
export async function preview(t, done) {
  if (on || snap || document.hidden) return; LEFT = ''; build(); load(t); const pts = everywhere(); if (!pts.length) return; let h = 5381; const key = [night.matches, innerWidth > 700, way.map(l => l.c[l.c.length - 1]), pn.map(p => [p.at, p.p && p.p.i])].join('|'); for (let i = 0; i < key.length; i++) h = (h * 33 ^ key.charCodeAt(i)) >>> 0; const had = await pGet('s:' + t.id); if (had && had.h === h) return; if (on || snap) return;
  const me = snap = {}, miss = missed; box.classList.add('snap'); box.hidden = false; try {
    await make(); if (snap !== me) return; map.resize(); map.jumpTo(look(pts, { max: 12.5, pitch: 0 })); pins(); await Promise.race([new Promise(r => map.once('idle', r)), wait(7000)]); if (snap !== me) return; const l = [...PINS.values()]; await Promise.all(l.map(p => p.e.querySelector('.pf')).filter(Boolean).map(face)); if (snap !== me) return;
    const k = Math.min(2, devicePixelRatio || 1), W = box.clientWidth, H = box.clientHeight, o = document.createElement('canvas'), g = o.getContext('2d'); o.width = W * k; o.height = H * k; await new Promise(r => { map.once('render', () => { g.fillStyle = colors(night.matches).space; g.fillRect(0, 0, o.width, o.height); g.drawImage(map.getCanvas(), 0, 0, o.width, o.height); r(); }); map.triggerRepaint(); }); g.scale(k, k);
    for (const p of l.sort((a, b) => a.c.n - b.c.n)) { const op = getComputedStyle(p.e).opacity; if (op === '0') continue; const c = map.project(p.m.getLngLat()), im = p.e.querySelector('img'), z = im ? 40 : 11; g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 7; g.shadowOffsetY = 2; g.fillStyle = p.e.style.getPropertyValue('--d') || '#fff'; g.beginPath(); g.roundRect(c.x - z / 2, c.y - z / 2, z, z, im ? 11 : z / 2); g.fill(); g.restore(); if (im) { try { await im.decode(); } catch (e) { continue; } g.save(); g.beginPath(); g.roundRect(c.x - z / 2 + 2.5, c.y - z / 2 + 2.5, z - 5, z - 5, 8.5); g.clip(); g.drawImage(im, c.x - z / 2 + 2.5, c.y - z / 2 + 2.5, z - 5, z - 5); g.restore(); } else { g.fillStyle = '#fff'; g.beginPath(); g.arc(c.x, c.y, 2.6, 0, 7); g.fill(); } }
    const b = await new Promise(r => o.toBlob(r, 'image/jpeg', .84)); if (b && snap === me && missed === miss) { await pSet('s:' + t.id, { h, b: await b.arrayBuffer() }); done && done(); }
  } catch (e) { /* the simple one stays */ } finally { if (snap === me) { snap = null; box.classList.remove('snap'); if (!on) box.hidden = true; clearPins(); } }
}

// ---------- the screen ----------
function build() {
  if (q('.mc')) return; box.innerHTML = '<div class="mc"></div><div class="mtop"></div><p class="mnote" hidden></p><div class="mbull" hidden><b></b><i></i></div><div class="mfind" hidden><input type="search" placeholder="Search" aria-label="Search for a place" autocomplete="off" autocorrect="off" enterkeyhint="search"><div class="mres" hidden></div></div><div class="mb"><div class="mdays"></div><div class="mrail"></div><div class="mpick" hidden></div><p class="mleg"><a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a><a href="https://openmaptiles.org" target="_blank" rel="noopener">© OpenMapTiles</a><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">Data from OpenStreetMap</a></p></div>' +
    '<div class="mplay" hidden><i class="mhead" hidden></i><div class="mbig" hidden><div class="mframe"></div></div><div class="mcap"></div><div class="mprog"></div><button class="mx" data-a="mapstop" aria-label="Close">' + I.cut + '</button><div class="mctl"><button data-a="mapprev" aria-label="Back">' + IC.prev + '</button><button data-a="maphold" aria-label="Pause">' + IC.pause + '</button><button data-a="mapnext" aria-label="Next">' + IC.next + '</button></div></div>';
  rail().addEventListener('scroll', swiped, { passive: true }); for (const n of ['pointerdown', 'wheel']) { rail().addEventListener(n, () => { GOAL = null; HELD = 0; }, { passive: true }); q('.mc').addEventListener(n, () => { FOL = null; HELD = 1; }, { passive: true, capture: true }); } writing(); q('.mfind input').addEventListener('input', e => search(e.target.value)); q('.mfind input').addEventListener('keydown', e => { if (e.key === 'Enter' && pick && pick.res && pick.res[0]) go2(pick.res[0]); });
  q('.mplay').addEventListener('click', e => { if (!e.target.closest('button') && play) hold(!play.hold); });
}
addEventListener('keydown', e => { if (!on || VIEW || dlg.open || (e.target.matches && e.target.matches('input,textarea'))) return; const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (play) { if (e.key === 'Escape') end(); else if (d) skip(d); else if (e.key === ' ') { e.preventDefault(); hold(!play.hold); } } else if (!pick && d && !e.target.closest('.maplibregl-canvas')) choose(cur + d); });
document.addEventListener('visibilitychange', () => { if (document.hidden && play) hold(true); });
Object.assign(act, {
  mapplay: start, mapstop: end, maphold() { if (play) hold(!play.hold); }, mapprev() { skip(-1); }, mapnext() { skip(1); }, mapagain() { end(); start(); }, mapall() { choose(0); },
  mapday(b) { const y = b.dataset.n; if (!y) return choose(0); choose(sl.findIndex(s => s.y === y), 'day'); },
  mapopen(b) { const e = b.closest('.mcard'), i = +e.dataset.i; if (i !== cur) return choose(i); open(); },
  mapsee(b) { const e = b.closest('.mcard'), i = +e.dataset.i; if (i !== cur) return choose(i); const s = sl[i], d = daysOf(T).find(x => x.y === s.y); openView(b.dataset.p, s.ps.map(p => ({ p, i: d.items.find(x => x.id === s.id) }))); },
  mapread() { const s = sl[cur]; V.at = s.key; note(); go({ s: 'day', t: T.id, y: s.y, hit: s.id || undefined, map: 1 }); },
  mapplace(b) { const s = sl[+b.closest('.mcard').dataset.i]; V.at = s.key; note(); go({ s: 'map', t: T.id, pick: s.key }); }, maplost() { if (dlg.open) dlg.close(); const l = lost()[0]; if (l) go({ s: 'map', t: T.id, pick: l.key }); },
  mapset() { setPlace(false); }, mapsetall() { setPlace(true); }, mapskip() { const sk = [...(pick.skipped || []), pick.key], l = lost().filter(x => !sk.includes(x.key)); if (!l.length) { BACK = 1; return goBack(); } pick = null; go({ s: 'map', t: T.id, pick: l[0].key }, 'swap'); if (pick) pick.skipped = sk; },
  mapsug(b) { go2(pick.sug[+b.dataset.k]); }, mapfound(b) { go2(pick.res[+b.dataset.k]); }, mapkeep() { dlg.close(); keepMap(); },
  mapmenu() { const n = lost().length; sheet('<h3>Map</h3><div class="list">' + (n ? row('maplost', 'Add places <small>' + (n === 1 ? '1 moment has none' : n + ' moments have none') + '</small>') : '') + row('mapkeep', 'Keep this trip’s map on the phone <small>For when there’s no signal</small>') + '</div><p class="note">Photos bring their places along when Options, Location is on in the photo picker. Adding the same photos again fills in the ones that are missing.</p><p class="note">Map: OpenFreeMap, © OpenMapTiles, data from OpenStreetMap. Place search: Photon by komoot. Outlines: Natural Earth. Airports: OurAirports.</p>'); }
});
export function show(t) {
  if (on && (noting() || (rolling() && !pick && !V.pick && T && T.id === t.id))) { LATE = 1; return; } build(); snap = null; box.classList.remove('snap'); const fresh = !on || !T || T.id !== t.id; on = true; box.hidden = false; const key = V.at; say(noMap && !map ? noMap : ''); const changed = load(t); if (fresh) { if (key) cur = Math.max(0, sl.findIndex(s => s.key === key)); else if (!changed) cur = 0; delete V.at; if (key && LEFT === t.id + key && WIDE) box.classList.add('wide'); cards(); mark(); }
  if (V.pick) return picker(V.pick); const back = pick, live = map && box.classList.contains('ready'); unpick(); if (live && fresh) map.resize();
  if (fresh || back) { const stay = fresh && map && !changed && key && LEFT === t.id + key; const see = () => { if (!on || pick || play) return; if (stay) return pins(); if (cur && sl[cur].pts.length) choose(cur); else whole(fresh); pins(); }; if (live) see(); else (STILL || Promise.resolve()).then(() => on && make()).then(() => { if (!on) return; map.resize(); see(); map.once('idle', () => ready()); setTimeout(ready, 450); }).catch(() => {}); } BACK = 0; if (live) pins(); // (drawing it at full size for the first time takes a moment: that waits until nothing moves)
}
/** Stops making the trip page's picture (something was touched, or another page comes). */
export function quit() { if (!snap) return; snap = null; box.classList.remove('snap'); if (!on) box.hidden = true; clearPins(); if (map) map.stop(); }
/** soft: it stays in sight while the app moves on to the next page, and goes when that's done (gone). */
export function hide(soft) { if (!on) return; if (play) end(); unpick(); WIDE = tall(); shut(); on = false; FOL = null; LEFT = T.id + (sl[cur] || {}).key; if (map) map.stop(); if (!soft) gone(); }
export function gone() { if (on || snap || box.hidden) return; box.hidden = true; if (!V.map) clearPins(); /* (a day opened from here: coming back, everything is just as it was) */ box.querySelectorAll(':scope>.mtile,:scope>.fix').forEach(e => e.remove()); }
/** The back button: true when it only left something on the map. */
export function back() { if (play) { end(); return true; } if (pick) { goBack(); return true; } return false; }
/** The pin a photo is in now, alone or in a group. */
export const pinOf = pid => { const k = pn.findIndex(x => x.p && x.p.i === pid); if (k < 0) return null; for (const p of PINS.values()) if (holds(p.c, k)) return p.e.querySelector('.pf') || p.e; return null; };
export const state = () => ({ sl, way, pn, cur, map, play, pick, pins: PINS, lev, make });
