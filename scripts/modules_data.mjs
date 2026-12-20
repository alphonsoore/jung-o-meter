// Data-feed modules. Each returns {tests: Map(date -> [{c, id, p}]), o?: Map(date -> {key: value})}.
// p is a p-value (small = unusual). A missing source simply yields no test for that date.
import {DAY, iso, get, sleep, clamp, rowsOf, utcOf, splitCsv, rankP, fisherP, poissonTail, binomTail, hyperTail, digitP} from "./lib.mjs";

const addTest = (tests, d, t) => { if (t.p != null && isFinite(t.p)) { if (!tests.has(d)) tests.set(d, []); tests.get(d).push(t); } };
const prevO = (ctx, key) => { const m = new Map(); for (const [d, v] of ctx.prev) if (v && v.o && v.o[key] != null) m.set(d, v.o[key]); return m; };
const pushInt = (ctx, d, v) => { if (Number.isFinite(v)) { if (!ctx.shared.ints.has(d)) ctx.shared.ints.set(d, []); ctx.shared.ints.get(d).push(Math.round(v)); } };
const fromTo = ctx => [ctx.startMs - 400 * DAY, ctx.today];
const day = t => iso(t);

// ---------------- attention: Wikipedia, GDELT, Mastodon ----------------
async function wiki(project, title, fromMs, toMs) {
  const f = t => iso(t).replaceAll("-", "") + "00";
  const j = await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${project}.wikipedia/all-access/user/${encodeURIComponent(title)}/daily/${f(fromMs)}/${f(toMs)}`);
  const m = new Map(); for (const it of (j && j.items) || []) { const t = String(it.timestamp); m.set(`${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`, it.views); }
  return m;
}
async function gdelt(q) {
  const j = await get(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=timelinevol&timespan=12m&format=json`);
  const sum = new Map(), cnt = new Map();
  for (const s of (j && j.timeline) || []) for (const x of s.data || []) { const t = String(x.date), d = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`; sum.set(d, (sum.get(d) || 0) + x.value); cnt.set(d, (cnt.get(d) || 0) + 1); }
  for (const [d, v] of sum) sum.set(d, v / cnt.get(d));
  return sum;
}
export async function attention(ctx) {
  const tests = new Map(), [from] = fromTo(ctx), to = ctx.today - DAY;
  const basket = new Map();
  for (const a of ["Synchronicity", "Coincidence", "Déjà_vu", "Carl_Jung"]) {
    try { for (const [d, v] of await wiki("en", a, from, to)) basket.set(d, (basket.get(d) || 0) + v); } catch (e) { ctx.warn("wiki en " + a + ": " + e.message); }
  }
  for (const d of ctx.win) { addTest(tests, d, {c: "attention", id: "wiki-en", p: rankP(basket, d, {tail: "hi", minN: 60})}); if (basket.has(d)) pushInt(ctx, d, basket.get(d)); }
  const langs = [["en", "Synchronicity"], ["de", "Synchronizität"], ["fr", "Synchronicité"], ["es", "Sincronicidad"], ["it", "Sincronicità"], ["pt", "Sincronicidade"], ["ru", "Синхронистичность"], ["ja", "共時性"]];
  const series = [];
  for (const [l, t] of langs) { try { const s = await wiki(l, t, from, to); if (s.size > 60) series.push(s); } catch (e) { ctx.warn("wiki " + l + ": " + e.message); } }
  for (const d of ctx.win) {
    const ps = series.map(s => rankP(s, d, {tail: "hi", minN: 60})).filter(p => p != null);
    if (ps.length >= 3) addTest(tests, d, {c: "attention", id: "wiki-intl", p: fisherP(ps).p});
  }
  return {tests};
}

// ---------------- space weather ----------------
export async function space(ctx) {
  const tests = new Map(), o = new Map(), [from] = fromTo(ctx);
  // planetary Kp: GFZ history, NOAA recent and 3-day forecast, stored values
  const kp = prevO(ctx, "kp");
  try {
    const j = await get(`https://kp.gfz-potsdam.de/app/json/?start=${iso(from)}T00:00:00Z&end=${iso(ctx.today)}T23:59:59Z&index=Kp`);
    if (j && j.datetime && j.Kp) { const acc = new Map(); j.datetime.forEach((t, i) => { const d = String(t).slice(0, 10), a = acc.get(d) || [0, 0]; a[0] += j.Kp[i]; a[1]++; acc.set(d, a); }); for (const [d, [s, n]] of acc) if (n >= 6) kp.set(d, Math.round(s / n * 100) / 100); }
  } catch (e) { ctx.warn("gfz kp: " + e.message); }
  try {
    const base = "https://services.swpc.noaa.gov/products/", slots = new Map();
    const [obs, fc] = await Promise.all([get(base + "noaa-planetary-k-index.json"), get(base + "noaa-planetary-k-index-forecast.json")]);
    for (const j of [fc, obs]) for (const r of rowsOf(j)) { const t = utcOf(r.time_tag), v = parseFloat(r.kp); if (t != null && isFinite(v)) slots.set(t, v); }
    const acc = new Map(); for (const [t, v] of slots) { const d = iso(t), a = acc.get(d) || [0, 0]; a[0] += v; a[1]++; acc.set(d, a); }
    for (const [d, [s, n]] of acc) if (n >= 6) kp.set(d, Math.round(s / n * 100) / 100);
  } catch (e) { ctx.warn("noaa kp: " + e.message); }
  for (const d of ctx.win) { addTest(tests, d, {c: "space", id: "kp", p: rankP(kp, d, {tail: "hi", minN: 30})}); if (kp.has(d) && d <= ctx.todayIso) o.set(d, {...(o.get(d) || {}), kp: kp.get(d)}); }
  // sunspot number
  try {
    const t = await get("https://www.sidc.be/SILSO/DATA/SN_d_tot_V2.0.csv", "text"), sn = new Map();
    for (const r of splitCsv(t || "", ";")) { const v = parseFloat(r[4]); if (r.length >= 5 && v >= 0) sn.set(`${r[0]}-${r[1].padStart(2, "0")}-${r[2].padStart(2, "0")}`, v); }
    for (const d of ctx.win) { addTest(tests, d, {c: "space", id: "sunspots", p: rankP(sn, d, {tail: "hi", minN: 60})}); if (sn.has(d)) pushInt(ctx, d, sn.get(d)); }
  } catch (e) { ctx.warn("sunspots: " + e.message); }
  // solar wind speed and southward field (7-day feeds, stored as they arrive)
  try {
    const base = "https://services.swpc.noaa.gov/products/solar-wind/";
    const [pl, mg] = await Promise.all([get(base + "plasma-7-day.json"), get(base + "mag-7-day.json")]);
    const daily = (rows, key) => { const a = new Map(); for (const r of rows) { const t = utcOf(r.time_tag), v = parseFloat(r[key]); if (t == null || !isFinite(v)) continue; const d = iso(t), x = a.get(d) || [0, 0]; x[0] += v; x[1]++; a.set(d, x); } const m = new Map(); for (const [d, [s, n]] of a) if (n >= 600) m.set(d, Math.round(s / n * 10) / 10); return m; };
    const sw = prevO(ctx, "sw"), bz = prevO(ctx, "bz");
    for (const [d, v] of daily(rowsOf(pl), "speed")) sw.set(d, v);
    for (const [d, v] of daily(rowsOf(mg), "bz_gsm")) bz.set(d, v);
    for (const d of ctx.win) {
      addTest(tests, d, {c: "space", id: "wind", p: rankP(sw, d, {tail: "hi", minN: 12})});
      addTest(tests, d, {c: "space", id: "bz", p: rankP(bz, d, {tail: "lo", minN: 12})});
      const e = {}; if (sw.has(d)) e.sw = sw.get(d); if (bz.has(d)) e.bz = bz.get(d); if (Object.keys(e).length) o.set(d, {...(o.get(d) || {}), ...e});
    }
  } catch (e) { ctx.warn("solar wind: " + e.message); }
  // M and X flares (7-day feed, stored)
  try {
    const j = await get("https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json");
    if (Array.isArray(j)) {
      const fl = prevO(ctx, "fl"), cov = ctx.today - 6 * DAY, cnt = new Map();
      for (const f of j) { const t = utcOf(f.max_time || f.begin_time), cls = String(f.max_class || ""); if (t != null && /^[MX]/.test(cls)) { ctx.shared.events.flares.push(t); cnt.set(iso(t), (cnt.get(iso(t)) || 0) + 1); } }
      for (let t = cov; t <= ctx.today; t += DAY) fl.set(iso(t), cnt.get(iso(t)) || 0);
      for (const d of ctx.win) { addTest(tests, d, {c: "flares", id: "flares", p: rankP(fl, d, {tail: "hi", minN: 12})}); if (fl.has(d)) o.set(d, {...(o.get(d) || {}), fl: fl.get(d)}); }
      ctx.shared.flareSeries = fl;
    }
  } catch (e) { ctx.warn("flares: " + e.message); }
  return {tests, o};
}

// ---------------- earthquakes, near-Earth objects ----------------
const rad = x => x * Math.PI / 180;
function gcKm(la1, lo1, la2, lo2) { const a = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(a))); }
export async function seismic(ctx) {
  const tests = new Map(), [from] = fromTo(ctx);
  const t = await get(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&starttime=${iso(from)}&endtime=${iso(ctx.today + DAY)}&minmagnitude=5&orderby=time-asc`, "text");
  if (!t) throw new Error("no USGS response");
  const rows = splitCsv(t), h = rows[0].map(x => x.toLowerCase()), it = h.indexOf("time"), ia = h.indexOf("latitude"), io = h.indexOf("longitude");
  if (it < 0 || ia < 0 || io < 0) throw new Error("USGS columns not found");
  const byDay = new Map(), cnt = new Map();
  for (const r of rows.slice(1)) { const ms = Date.parse(r[it]), la = parseFloat(r[ia]), lo = parseFloat(r[io]); if (!isFinite(ms) || !isFinite(la) || !isFinite(lo)) continue; const d = iso(ms); (byDay.get(d) || byDay.set(d, []).get(d)).push({ms, la, lo}); cnt.set(d, (cnt.get(d) || 0) + 1); ctx.shared.events.quakes.push(ms); }
  const q = (1 - Math.cos(500 / 6371)) / 2;
  for (const d of ctx.win) {
    if (d > ctx.todayIso) continue;
    if (!cnt.has(d)) cnt.set(d, 0);
    addTest(tests, d, {c: "quakes", id: "quake-count", p: rankP(cnt, d, {tail: "hi", minN: 60})});
    const ev = byDay.get(d) || [];
    let k = 0; for (let a = 0; a < ev.length; a++) for (let b = a + 1; b < ev.length; b++) if (gcKm(ev[a].la, ev[a].lo, -ev[b].la, ev[b].lo + 180) < 500) k++;
    addTest(tests, d, {c: "quakes", id: "antipodal", p: poissonTail(k, ev.length * (ev.length - 1) / 2 * q)});
  }
  ctx.shared.quakeSeries = cnt;
  return {tests};
}
export async function neo(ctx) {
  const tests = new Map(), [from] = fromTo(ctx);
  const j = await get(`https://ssd-api.jpl.nasa.gov/cad.api?date-min=${iso(from)}&date-max=${iso(ctx.endMs + DAY)}&dist-max=0.05&sort=date`);
  if (!j || !j.fields || !j.data) throw new Error("no CNEOS data");
  const ijd = j.fields.indexOf("jd"), cnt = new Map();
  if (ijd < 0) throw new Error("CNEOS jd column missing");
  for (const r of j.data) { const ms = (parseFloat(r[ijd]) - 2440587.5) * DAY; if (!isFinite(ms)) continue; cnt.set(iso(ms), (cnt.get(iso(ms)) || 0) + 1); ctx.shared.events.neo.push(ms); }
  for (let t = from; t <= ctx.endMs; t += DAY) if (!cnt.has(iso(t))) cnt.set(iso(t), 0);
  for (const d of ctx.win) addTest(tests, d, {c: "neo", id: "neo-count", p: rankP(cnt, d, {tail: "hi", minN: 60})});
  ctx.shared.neoSeries = cnt;
  return {tests};
}
// Six-hour blocks of one day in which two different event streams both fire, against what independence predicts.
export async function coincide(ctx) {
  const tests = new Map(), E = ctx.shared.events, BL = 4;
  const blocks = ev => { const m = new Map(); for (const t of ev) { const d = iso(t); (m.get(d) || m.set(d, new Set()).get(d)).add(Math.floor(new Date(t).getUTCHours() / 6)); } return m; };
  const rate = (series, d) => { if (!series) return null; let s = 0, n = 0; for (let k = 1; k <= 365; k++) { const v = series.get(iso(Date.parse(d) - k * DAY)); if (v != null) { s += v; n++; } } return n >= 12 ? 1 - Math.exp(-(s / n) / BL) : null; };
  const streams = [
    {h: blocks(E.quakes), series: ctx.shared.quakeSeries, upTo: ctx.todayIso},
    {h: blocks(E.neo), series: ctx.shared.neoSeries, upTo: "9999"},
    {h: blocks(E.flares), series: ctx.shared.flareSeries, from: iso(ctx.today - 6 * DAY), upTo: ctx.todayIso},
    {h: blocks(E.eonet), series: ctx.shared.eonetSeries, upTo: ctx.todayIso},
    {h: blocks(E.jumps), series: ctx.shared.jumpSeries, upTo: ctx.todayIso},
    {h: blocks(E.astro), prior: 1 - Math.exp(-(100 / 365) / BL), upTo: "9999"}
  ];
  for (const d of ctx.win) {
    const act = streams.filter(s => d <= s.upTo && (!s.from || d >= s.from)).map(s => ({h: s.h.get(d) || new Set(), q: s.prior != null ? s.prior : rate(s.series, d)})).filter(s => s.q != null);
    if (act.length < 2) continue;
    let K = 0, lam = 0;
    for (let b = 0; b < BL; b++) if (act.filter(s => s.h.has(b)).length >= 2) K++;
    for (let a = 0; a < act.length; a++) for (let b = a + 1; b < act.length; b++) lam += BL * act[a].q * act[b].q;
    addTest(tests, d, {c: "coincide", id: "same-block", p: poissonTail(K, lam)});
  }
  return {tests};
}

// ---------------- markets ----------------
const STOOQ = ["^spx", "^dji", "^ndq", "^dax", "^ukx", "^cac", "^nkx", "^hsi", "xauusd", "cl.f", "eurusd", "btc.v"];
const FRED = [["SP500", "^spx"], ["DJIA", "^dji"], ["NASDAQCOM", "^ndq"], ["NIKKEI225", "^nkx"], ["DCOILWTICO", "cl.f"], ["DEXUSEU", "eurusd"], ["DEXJPUS", null], ["DEXUSUK", null]];
async function stooq(sym) {
  const t = await get(`https://stooq.com/q/d/l/?s=${encodeURIComponent(sym)}&i=d`, "text");
  const m = new Map(); if (!t || !/^date/i.test(t)) return m;
  for (const r of splitCsv(t).slice(1)) { const v = parseFloat(r[4]); if (/^\d{4}-\d{2}-\d{2}$/.test(r[0]) && isFinite(v)) m.set(r[0], v); }
  return m;
}
async function fred(id) {
  const t = await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`, "text");
  const m = new Map(); if (!t) return m;
  for (const r of splitCsv(t).slice(1)) { const v = parseFloat(r[1]); if (/^\d{4}-\d{2}-\d{2}$/.test(r[0]) && isFinite(v) && v > 0) m.set(r[0], v); }
  return m;
}
function eig1(M) { const n = M.length; let v = new Array(n).fill(1 / Math.sqrt(n)), lam = 0; for (let it = 0; it < 60; it++) { const w = M.map(row => row.reduce((s, x, j) => s + x * v[j], 0)), nr = Math.hypot(...w) || 1; lam = nr; v = w.map(x => x / nr); } return lam; }
function corr(a, b) { const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; } return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0; }
export async function markets(ctx) {
  const tests = new Map(), [from] = fromTo(ctx);
  try { // VIX: Cboe, FRED as a backup
    let vix = new Map();
    try {
      const t = await get("https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv", "text"), rows = splitCsv(t || "");
      let h = -1, iD = -1, iC = -1;
      for (let k = 0; k < Math.min(6, rows.length) && h < 0; k++) { const c = rows[k].map(x => x.toUpperCase()), a = c.findIndex(x => x.includes("DATE")), b = c.findIndex(x => x.includes("CLOSE")); if (a >= 0 && b >= 0) { h = k; iD = a; iC = b; } }
      if (h >= 0) for (const r of rows.slice(h + 1)) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(r[iD] || ""), v = parseFloat(r[iC]); if (m && isFinite(v)) vix.set(`${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`, v); }
    } catch (e) { ctx.warn("cboe vix: " + e.message); }
    if (vix.size < 100) vix = await fred("VIXCLS");
    for (const d of ctx.win) { addTest(tests, d, {c: "markets", id: "vix", p: rankP(vix, d, {tail: "hi", minN: 60})}); if (vix.has(d)) pushInt(ctx, d, vix.get(d) * 100); }
  } catch (e) { ctx.warn("vix: " + e.message); }
  const close = new Map();
  for (const s of STOOQ) { try { const c = await stooq(s); if (c.size >= 200) close.set(s, c); await sleep(400); } catch (e) { ctx.warn("stooq " + s + ": " + e.message); } }
  for (const [id, twin] of FRED) { if (twin && close.has(twin)) continue; try { const c = await fred(id); if (c.size >= 200) close.set(id, c); await sleep(300); } catch (e) { ctx.warn("fred " + id + ": " + e.message); } }
  const ret = new Map();
  for (const [s, c] of close) { const r = new Map(); let pd = null; for (const d of [...c.keys()].sort()) { if (pd) r.set(d, c.get(d) / c.get(pd) - 1); pd = d; } ret.set(s, r); }
  const all = [...ret.keys()];
  if (all.length >= 6) {
    for (const d of ctx.win) for (const [s, c] of close) if (c.has(d)) pushInt(ctx, d, c.get(d) * 100);
    const dates = [...new Set(all.flatMap(s => [...ret.get(s).keys()]))].sort().filter(d => Date.parse(d) >= from);
    const sign = new Map(), joint = new Map(), absr = new Map(), morck = new Map(), jump = new Map();
    const absSeries = new Map(all.map(s => [s, new Map([...ret.get(s)].map(([d, v]) => [d, Math.abs(v)]))])), lag = 60, core = all.slice(0, 12);
    dates.forEach((d, i) => {
      const present = all.filter(s => ret.get(s).has(d));
      if (present.length >= 6) { const k = present.filter(s => ret.get(s).get(d) > 0).length; sign.set(d, Math.abs(2 * k - present.length) / present.length); }
      const ps = present.map(s => rankP(absSeries.get(s), d, {tail: "hi", minN: 100})).filter(p => p != null);
      if (ps.length >= 6) joint.set(d, ps.reduce((s, p) => s - 2 * Math.log(p), 0) / (2 * ps.length));
      if (i >= lag) {
        const w = dates.slice(i - lag + 1, i + 1), X = core.map(s => w.map(dd => ret.get(s).get(dd) || 0));
        absr.set(d, eig1(X.map(a => X.map(b => corr(a, b)))) / X.length);
        const vals = X.map((xi, k) => { const others = w.map((_, t) => X.reduce((s, x, j) => j === k ? s : s + x[t], 0) / (X.length - 1)); const r = corr(xi, others), r2 = Math.min(.999, r * r); return Math.log(r2 / (1 - r2)); });
        morck.set(d, vals.reduce((s, x) => s + x, 0) / vals.length);
        let big = 0; for (const s of present) { const hist = w.slice(0, -1).map(dd => ret.get(s).get(dd)).filter(x => x != null), mu = hist.reduce((a, b) => a + b, 0) / (hist.length || 1), sd = Math.sqrt(hist.reduce((a, b) => a + (b - mu) ** 2, 0) / (hist.length || 1)); if (sd > 0 && Math.abs(ret.get(s).get(d) - mu) > 2.5 * sd) big++; }
        jump.set(d, big >= 3 ? 1 : 0);
      }
    });
    for (const [d, v] of jump) if (v) ctx.shared.events.jumps.push(Date.parse(d + "T21:00:00Z"));
    ctx.shared.jumpSeries = jump;
    for (const d of ctx.win) {
      addTest(tests, d, {c: "markets", id: "sign-concordance", p: rankP(sign, d, {tail: "hi", minN: 100})});
      addTest(tests, d, {c: "markets", id: "joint-extremity", p: rankP(joint, d, {tail: "hi", minN: 100})});
      addTest(tests, d, {c: "markets", id: "absorption", p: rankP(absr, d, {tail: "hi", minN: 100})});
      addTest(tests, d, {c: "markets", id: "synchronicity-morck", p: rankP(morck, d, {tail: "hi", minN: 100})});
    }
  } else ctx.warn(`markets: only ${all.length} assets readable, need 6`);
  return {tests};
}

// ---------------- weather ----------------
const CITIES = [[40.7, -74], [34.1, -118.2], [19.4, -99.1], [-23.5, -46.6], [-34.6, -58.4], [51.5, -.1], [48.9, 2.4], [52.5, 13.4], [55.8, 37.6], [30, 31.2], [6.5, 3.4], [-26.2, 28], [28.6, 77.2], [19.1, 72.9], [39.9, 116.4], [31.2, 121.5], [35.7, 139.7], [37.6, 127], [-33.9, 151.2], [1.35, 103.8]];
export async function weather(ctx) {
  const tests = new Map();
  const j = await get(`https://api.open-meteo.com/v1/forecast?latitude=${CITIES.map(c => c[0]).join(",")}&longitude=${CITIES.map(c => c[1]).join(",")}&hourly=pressure_msl&past_days=92&forecast_days=5&timezone=UTC`);
  if (!Array.isArray(j) || j.length < 10) throw new Error("no multi-location weather");
  const perCity = j.map(c => { const a = new Map(); (c.hourly.time || []).forEach((t, i) => { const v = c.hourly.pressure_msl[i]; if (v == null) return; const d = String(t).slice(0, 10), x = a.get(d) || [0, 0]; x[0] += v; x[1]++; a.set(d, x); }); const m = new Map(); for (const [d, [s, n]] of a) if (n >= 20) m.set(d, s / n); return m; });
  const z = perCity.map(m => { const v = [...m.values()], mu = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - mu) ** 2, 0) / v.length) || 1; return new Map([...m].map(([d, x]) => [d, (x - mu) / sd])); });
  const ext = new Map(), sgn = new Map();
  for (const d of new Set(z.flatMap(m => [...m.keys()]))) { const zs = z.map(m => m.get(d)).filter(x => x != null); if (zs.length < 10) continue; ext.set(d, zs.filter(x => Math.abs(x) >= 1.645).length); sgn.set(d, Math.abs(zs.filter(x => x > 0).length - zs.length / 2)); }
  for (const d of ctx.win) { addTest(tests, d, {c: "weather", id: "pressure-extremes", p: rankP(ext, d, {tail: "hi", look: 100, minN: 30})}); addTest(tests, d, {c: "weather", id: "pressure-sign", p: rankP(sgn, d, {tail: "hi", look: 100, minN: 30})}); }
  return {tests};
}

// ---------------- culture ----------------
const STORES = ["us", "gb", "ca", "au", "de", "fr", "it", "es", "br", "mx", "jp", "kr", "in", "nl", "se", "no", "dk", "fi", "pl", "tr", "za", "ar", "cl", "co", "ph", "id", "th", "sg", "nz", "ie"];
export async function culture(ctx) {
  const tests = new Map(), o = new Map();
  try { // Powerball: overlap of consecutive draws, hypergeometric
    const j = await get("https://data.ny.gov/resource/d6yy-54nr.json?$limit=600&$order=draw_date%20DESC");
    if (Array.isArray(j)) {
      const draws = j.map(r => ({d: String(r.draw_date).slice(0, 10), n: String(r.winning_numbers).trim().split(/\s+/).slice(0, 5).map(Number)})).filter(x => x.n.length === 5 && x.n.every(isFinite)).sort((a, b) => a.d < b.d ? -1 : 1);
      for (let i = 1; i < draws.length; i++) { if (!ctx.win.includes(draws[i].d) || draws[i].d < "2015-10-07") continue; const k = draws[i].n.filter(x => draws[i - 1].n.includes(x)).length; addTest(tests, draws[i].d, {c: "culture", id: "powerball", p: hyperTail(k, 69, 5, 5)}); }
    }
  } catch (e) { ctx.warn("powerball: " + e.message); }
  const ch = prevO(ctx, "ch");
  try { // how many storefronts share the same number one song
    const top = []; for (const cc of STORES) { try { const j = await get(`https://rss.applemarketingtools.com/api/v2/${cc}/music/most-played/10/songs.json`); const r = j && j.feed && j.feed.results && j.feed.results[0]; if (r) top.push(r.id); } catch (e) { /* storefront missing */ } }
    if (top.length >= 20) { const c = new Map(); for (const t of top) c.set(t, (c.get(t) || 0) + 1); ch.set(ctx.todayIso, Math.round(Math.max(...c.values()) / top.length * 1000) / 1000); o.set(ctx.todayIso, {ch: ch.get(ctx.todayIso)}); }
  } catch (e) { ctx.warn("charts: " + e.message); }
  for (const d of ctx.win) addTest(tests, d, {c: "culture", id: "charts", p: rankP(ch, d, {tail: "hi", minN: 12})});
  return {tests, o};
}

// ---------------- digits ----------------
export async function digits(ctx) {
  const tests = new Map();
  for (const d of ctx.win) {
    const v = ctx.shared.ints.get(d); if (!v || v.length < 8) continue;
    const cnt = new Array(10).fill(0); for (const x of v) cnt[Math.abs(x) % 10]++;
    addTest(tests, d, {c: "digits", id: "last-digit", p: digitP(v.length, Math.max(...cnt))});
  }
  return {tests};
}
