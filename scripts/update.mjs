#!/usr/bin/env node
// Jung-o-Meter daily job. Node 20+, no dependencies.
//
// Each module turns one observable phenomenon into p-values ("how surprising is today under chance?").
// Tests are grouped into clusters that share a physical cause. Within a cluster only the strongest test counts,
// corrected for the number of tests run (Sidak, the look-elsewhere correction). Clusters are combined with
// Fisher's method, then recalibrated against the clusters' own history by permutation once enough exists.
// jungs = 12 x bits of surprise (p = 2^-bits), so 144 jungs = 12 bits = p of about 1 in 4096.
import {readFile, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {DAY, iso, clamp, rng, fisherP, sidak, permP} from "./lib.mjs";
import {astro, calendar} from "./modules_astro.mjs";
import {attention, space, seismic, neo, coincide, markets, weather, culture, digits} from "./modules_data.mjs";
import {iching} from "./modules_iching.mjs";
import {testimony, news, echo, archives, hazards} from "./modules_voices.mjs";

const FILE = process.env.HISTORY_FILE || fileURLToPath(new URL("../history.json", import.meta.url));
const AHEAD = 5, BEHIND = 10, MIN_CLUSTERS = 3, MIN_PERM = 30;
const BACKFILL = Math.max(0, parseInt(process.env.BACKFILL_DAYS || "0", 10) || 0);
const n = new Date(), today = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
const startMs = today - Math.max(BEHIND, BACKFILL) * DAY, endMs = today + AHEAD * DAY;
const win = []; for (let t = startMs; t <= endMs; t += DAY) win.push(iso(t));
const todayIso = iso(today);

const old = JSON.parse(await readFile(FILE, "utf8").catch(() => '{"days":{}}'));
const prev = new Map(Object.entries(old.days || {}));
const warns = [], counts = {};
const ctx = {win, today, todayIso, startMs, endMs, prev, shared: {astro: new Map(), events: {quakes: [], neo: [], flares: [], eonet: [], jumps: [], astro: []}, ints: new Map()},
  warn: m => { warns.push(m); console.log("::warning::" + m); }};

const ORDER = [["astro", astro], ["calendar", calendar], ["attention", attention], ["testimony", testimony], ["news", news], ["echo", echo], ["archives", archives],
  ["space", space], ["seismic", seismic], ["neo", neo], ["hazards", hazards], ["markets", markets], ["coincide", coincide], ["weather", weather], ["culture", culture], ["digits", digits]];
const tests = new Map(), omap = new Map(), mmap = new Map(), ctlmap = new Map(), icmap = new Map(), tcmap = new Map(), iqmap = new Map(), fxmap = new Map();
let feeds = 0;
for (const [name, fn] of [...ORDER, ["iching", iching]]) {
  try {
    const r = await fn(ctx); let cnt = 0;
    for (const [d, T] of r.tests || []) { if (!tests.has(d)) tests.set(d, []); tests.get(d).push(...T); cnt += T.length; }
    for (const [d, v] of r.o || []) omap.set(d, {...(omap.get(d) || {}), ...v});
    for (const [d, v] of r.m || []) mmap.set(d, v);
    for (const [d, v] of r.ic || []) icmap.set(d, v);
    for (const [d, v] of r.tc || []) tcmap.set(d, v);
    for (const [d, v] of r.iq || []) iqmap.set(d, v);
    for (const [d, v] of r.fx || []) fxmap.set(d, v);
    for (const [d, v] of r.ctl || []) ctlmap.set(d, v);
    if (cnt && !["astro", "calendar", "digits"].includes(name)) feeds++;
    counts[name] = cnt; console.log(`${name}: ${cnt} tests`);
  } catch (e) { counts[name] = 0; ctx.warn(`${name} failed: ${e.message}`); }
}
if (!feeds) { console.error("No data feed could be read. history.json left unchanged."); process.exit(1); }

// ---- pass 1: cluster p-values for every day that needs scoring
const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const days = {}, work = new Map(), cols = new Map();
const addCol = (c, p) => (cols.get(c) || cols.set(c, []).get(c)).push(p);
for (const [d, v] of prev) { if (!win.includes(d) && !(v.s && v.j === undefined)) days[d] = v; if (v.cp && !v.fc && !win.includes(d)) for (const [c, p] of Object.entries(v.cp)) addCol(c, p); }
for (const d of win) {
  const was = prev.get(d), o = {...((was && was.o) || {}), ...(omap.get(d) || {})};
  if (was && was.j != null && was.v === 3 && !was.fc && d < todayIso) { days[d] = {...was, ...(mmap.has(d) && !was.m ? {m: mmap.get(d)} : {}), ...(Object.keys(o).length ? {o} : {})}; if (was.cp && !was.fc) for (const [c, p] of Object.entries(was.cp)) addCol(c, p); continue; }
  const byC = new Map();
  for (const t of tests.get(d) || []) if (t.p != null && isFinite(t.p)) (byC.get(t.c) || byC.set(t.c, []).get(t.c)).push(t.p);
  const cp = {}; for (const [c, ps] of byC) cp[c] = sidak(Math.min(...ps), ps.length); // look-elsewhere correction within a cluster
  work.set(d, {was, o, cp});
  if (d <= todayIso && Object.keys(cp).length >= MIN_CLUSTERS) for (const [c, p] of Object.entries(cp)) addCol(c, p);
}
// ---- pass 2: combine clusters (Fisher), then calibrate by permutation against the clusters' own history
const rand = rng(20260101);
const METERS = {phase: ["phase"], weather: ["weather", "quakes"], space: ["space", "flares", "neo"]};
const METER_OF = Object.fromEntries(Object.entries(METERS).flatMap(([m, g]) => g.map(c => [c, m])));
for (const [d, {was, o, cp}] of work) {
  const all = Object.keys(cp), main = all.filter(c => !METER_OF[c]), ready = main.filter(c => (cols.get(c) || []).length >= MIN_PERM), cl = ready.length >= MIN_CLUSTERS ? ready : main, rec = {fc: d > todayIso, v: 3};
  if (cl.length >= MIN_CLUSTERS) {
    const f = fisherP(cl.map(c => cp[c]));
    let P = f.p, pp = null;
    if (cl.every(c => (cols.get(c) || []).length >= MIN_PERM)) { pp = permP(f.x, cl, cols, rand); P = pp; }
    const bits = -Math.log2(Math.max(P, 1e-12)), j = clamp(Math.round(12 * bits), 0, 144);
    const w = cl.map(c => -Math.log(Math.max(cp[c], 1e-300))), W = w.reduce((a, b) => a + b, 0), share = {};
    if (W > 0 && j > 0) { // largest-remainder split of the jungs across clusters
      const raw = w.map(x => j * x / W), fl = raw.map(Math.floor); let rem = j - fl.reduce((a, b) => a + b, 0);
      raw.map((x, i) => [x - fl[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rem > 0) { fl[i]++; rem--; } });
      cl.forEach((c, i) => { share[c] = fl[i]; });
    } else cl.forEach(c => { share[c] = 0; });
    Object.assign(rec, {j, k: cl.length, c: share, cp: Object.fromEntries(all.map(c => [c, Number(cp[c].toPrecision(3))])), pf: Number(f.p.toPrecision(3))});
    if (pp != null) rec.pp = Number(pp.toPrecision(3));
  } else rec.j = null;
  if (all.length) rec.cp = Object.fromEntries(all.map(c => [c, Number(cp[c].toPrecision(3))]));
  if (icmap.has(d)) rec.ic = icmap.get(d);
  const mt = {};
  for (const [name, group] of Object.entries(METERS)) {
    const have = all.filter(c => group.includes(c)), ok = have.filter(c => (cols.get(c) || []).length >= MIN_PERM), use = ok.length ? ok : have;
    if (!use.length) continue;
    const f = fisherP(use.map(c => cp[c])), P = ok.length ? permP(f.x, use, cols, rand) : f.p;
    mt[name] = clamp(Math.round(-12 * Math.log2(Math.max(P, 1e-12))), 0, 144);
  }
  if (Object.keys(mt).length) rec.mt = mt;
  const nr = rng(hash(d)); rec.nc = Math.round(-Math.log2(fisherP(Array.from({length: 12}, () => nr())).p) * 100) / 100; // negative control: pure noise through the same combiner
  if (mmap.has(d)) rec.m = mmap.get(d); else if (was && was.m) rec.m = was.m;
  if (ctlmap.has(d)) rec.ctl = ctlmap.get(d); else if (was && was.ctl != null) rec.ctl = was.ctl;
  if (Object.keys(o).length) rec.o = o;
  if (rec.j == null && !rec.m && !rec.o && !rec.cp) continue;
  days[d] = rec;
}

// S: phase, weather and space clusters combined, calibrated like the others; derived from stored cp, so older days need no refetch
for (const [d, r] of Object.entries(days)) {
  const use0 = Object.keys(r.cp || {}).filter(c => METER_OF[c]), ok = use0.filter(c => (cols.get(c) || []).length >= MIN_PERM), use = ok.length ? ok : use0;
  if (!use.length || (r.sv === 2 && d < todayIso && !r.fc)) continue; // past S stays put
  const f = fisherP(use.map(c => r.cp[c])), P = ok.length ? permP(f.x, use, cols, rand) : f.p;
  r.sv = 2;
  r.mt = {...r.mt, s: clamp(Math.round(-12 * Math.log2(Math.max(P, 1e-12))), 0, 144)};
}

// testimony counts per source and phrase (log only, not scored)
for (const [d, r] of Object.entries(days)) if (tcmap.has(d)) r.tc = {...r.tc, ...tcmap.get(d)};

// coins of each cast and of its forecast
for (const [k, map] of [["iq", iqmap], ["fx", fxmap]]) for (const [d, v] of map) if (win.includes(d)) { if (days[d]) days[d][k] = v; else if (k === "fx") days[d] = {fc: d > todayIso, j: null, fx: v}; }

// ---- diagnostics for today: which factors arrived, which did not, and why
// [test id, cluster, warning pattern, options]. kind: lag (source publishes a day late), opt (needs a token), day (only on some days), derived. key: stored series that must reach 12 days.
const EXPECT = [
  ["slow-clocks", "phase", "astro|horizons"], ["planets", "phase", "planets|horizons"], ["conjunctions", "phase", "planets|horizons"], ["slow2", "phase", "astro|horizons"], ["slow3", "phase", "astro|horizons"], ["slow4", "phase", "astro|horizons"],
  ["calendar", "calendar", "calendar"],
  ["aligned", "phase", "planets|horizons"], ["changing", "iching", "drand"], ["forecast", "iching", "drand", {kind: "day", note: "no forecast was cast for this date"}], ["recurrence", "iching", "drand"],
  ["wiki-en", "attention", "wiki en", {kind: "lag", note: "Wikipedia pageviews publish a day late"}], ["wiki-intl", "attention", "wiki [a-z]{2}:", {kind: "lag", note: "Wikipedia pageviews publish a day late"}],
  ["visitor-reports", "testimony", "github reports"], ["bluesky", "testimony", "bluesky", {key: "bs"}], ["mastodon", "testimony", "mastodon", {key: "ma"}], ["x", "testimony", "x counts", {kind: "opt"}], ["hn", "testimony", "^hn"], ["psych-se", "testimony", "psych-se"], ["platforms-agree", "testimony", "", {kind: "derived", note: "needs 3 platforms the same day"}],
  ["gdelt", "news", "gdelt"], ["gnews", "news", "google news", {key: "gn"}], ["gnews-outlets", "news", "google news", {key: "gnd"}], ["wiki-edits", "news", "wiki recent", {key: "wrc"}],
  ["shared-terms", "echo", "echo", {key: "er"}], ["language-overlap", "echo", "language overlap", {key: "xl"}],
  ["archive-org", "culture", "archive.org"], ["arxiv", "culture", "arxiv"], ["powerball", "culture", "powerball", {kind: "day", note: "only on draw days"}], ["charts", "culture", "charts", {key: "ch"}],
  ["kp", "space", "kp"], ["sunspots", "space", "sunspots", {kind: "lag", note: "sunspot data arrives days late"}], ["wind", "space", "solar wind", {key: "sw"}], ["bz", "space", "solar wind", {key: "bz"}],
  ["flares", "flares", "flares", {key: "fl"}],
  ["quake-count", "quakes", "seismic|usgs"], ["antipodal", "quakes", "seismic|usgs"], ["hazard-count", "quakes", "hazards|eonet"],
  ["neo-count", "neo", "neo failed|cneos"],
  ["same-block", "coincide", "coincide", {kind: "derived", note: "needs 2 event streams with enough history"}],
  ["vix", "markets", "vix|cboe", {kind: "lag", note: "market data lags a day"}], ["sign-concordance", "markets", "markets|stooq|fred", {kind: "lag", note: "market data lags a day"}], ["joint-extremity", "markets", "markets|stooq|fred", {kind: "lag", note: "market data lags a day"}], ["absorption", "markets", "markets|stooq|fred", {kind: "lag", note: "market data lags a day"}], ["synchronicity-morck", "markets", "markets|stooq|fred", {kind: "lag", note: "market data lags a day"}],
  ["pressure-extremes", "weather", "weather|open-meteo"], ["pressure-sign", "weather", "weather|open-meteo"],
  ["last-digit", "digits", "digits", {kind: "derived", note: "needs 8 or more prices and counts"}]
];
const have = key => { const d = new Set(); for (const [k, v] of prev) if (v && v.o && v.o[key] != null) d.add(k); for (const [k, v] of omap) if (v[key] != null) d.add(k); return d.size; };
const baseId = id => String(id).split(" ")[0];
function diagnose(d) {
  const dt = tests.get(d) || [], got = new Set(dt.map(t => t.c + ":" + baseId(t.id))), r = [], m = {};
  for (const [id, c, pat, opt = {}] of EXPECT) {
    if (got.has(c + ":" + id) || (id === "calendar" && dt.some(t => t.c === "calendar"))) { r.push(c + ":" + id); continue; }
    const w = pat ? warns.find(x => new RegExp(pat, "i").test(x)) : null;
    m[c + ":" + id] = d > todayIso ? "not computable for a future date"
      : w ? "error: " + w.replace(/^[^:]*:\s*/, "").slice(0, 110)
      : opt.kind === "opt" && !process.env.X_BEARER_TOKEN ? "optional: X_BEARER_TOKEN not set"
      : opt.key && have(opt.key) < 12 ? `stored history ${have(opt.key)} of 12 days`
      : opt.note || (id === "visitor-reports" ? "needs GITHUB_REPOSITORY" : "source returned nothing usable for this date");
  }
  return {r, m};
}
for (const d of work.keys()) if (days[d]) days[d].dg = diagnose(d);
const {r: received, m: missing} = diagnose(todayIso);
const todayRec = days[todayIso];
const diag = {date: todayIso, received, missing, clusters: Object.keys((work.get(todayIso) || {cp: {}}).cp), j: todayRec ? todayRec.j : null};
const keys = Object.keys(days).sort();
const body = keys.map(k => `  ${JSON.stringify(k)}:${JSON.stringify(days[k])}`).join(",\n");
await writeFile(FILE, `{\n"updated":${JSON.stringify(new Date().toISOString())},\n"unit":"1 jung = 1/12 bit of surprise; 144 jungs = p of 1 in 4096",\n"run":${JSON.stringify({tests: counts, warnings: warns.slice(0, 40).map(w => w.slice(0, 160))})},\n"diag":${JSON.stringify(diag)},\n"days":{\n${body}\n}\n}\n`);
const scored = keys.filter(k => days[k].j != null).length;
console.log(`history.json: ${keys.length} days, ${scored} scored`);
