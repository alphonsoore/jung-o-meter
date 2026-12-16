#!/usr/bin/env node
// Jung-o-Meter daily job. Node 20+, no dependencies.
// Reads four public sources, scores each 0-100, merges the result into history.json.
// Rule: nothing is invented. A source that cannot be read leaves null.
import {readFile, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";

const FILE = process.env.HISTORY_FILE || fileURLToPath(new URL("../history.json", import.meta.url));
const UA = `jung-o-meter/1.0 (+https://github.com/${process.env.GITHUB_REPOSITORY || "local"})`;
const AHEAD = 5, BEHIND = 10, FREEZE_DAYS = 3;
const BACKFILL = Math.max(0, parseInt(process.env.BACKFILL_DAYS || "0", 10) || 0);
const DAY = 864e5;
const iso = t => new Date(t).toISOString().slice(0, 10);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const n = new Date();
const today = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
const startMs = today - Math.max(BEHIND, BACKFILL) * DAY;
const dates = [];
for (let t = startMs; t <= today + AHEAD * DAY; t += DAY) dates.push(iso(t));

const SOURCES = {
  trends: {name: "Public attention", basis: "English Wikipedia daily human views of Synchronicity, Coincidence, Deja vu and Carl Jung, as a share of the trailing 90-day peak (100 = peak). Data lags one day."},
  markets: {name: "Market volatility", basis: "Cboe VIX daily close, 10 maps to 0 and 40 maps to 100. Trading days only. No forecast."},
  geomagnetic: {name: "Geomagnetic", basis: "NOAA SWPC planetary Kp, mean of 3-hour values per UTC day, 0-9 mapped to 0-100. Observed plus NOAA 3-day forecast."},
  lunar: {name: "Lunar", basis: "Closeness to new or full moon at 12:00 UTC from the mean synodic cycle, 100 at the exact moment. Computed, so it covers every day."}
};

async function get(url, as = "json") {
  let err;
  for (let k = 0; k < 3; k++) {
    try {
      const ac = new AbortController(), to = setTimeout(() => ac.abort(), 25000);
      const r = await fetch(url, {headers: {"User-Agent": UA, Accept: "*/*"}, signal: ac.signal});
      clearTimeout(to);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return as === "json" ? await r.json() : await r.text();
    } catch (e) { err = e; await new Promise(r => setTimeout(r, 1500 * (k + 1))); }
  }
  throw new Error(`${url}: ${err && err.message}`);
}

// ---- Public attention: Wikimedia pageviews -------------------------------
const ARTICLES = ["Synchronicity", "Coincidence", "Déjà_vu", "Carl_Jung"];
async function attention() {
  const fmt = t => iso(t).replaceAll("-", "") + "00";
  const from = startMs - 100 * DAY, to = today - DAY;
  const sums = new Map();
  for (const a of ARTICLES) {
    const j = await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(a)}/daily/${fmt(from)}/${fmt(to)}`);
    for (const it of (j && j.items) || []) {
      const t = String(it.timestamp), d = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
      sums.set(d, (sums.get(d) || 0) + it.views);
    }
  }
  if (!sums.size) throw new Error("no pageview data");
  const out = new Map();
  for (const d of dates) {
    if (!sums.has(d)) continue;
    const win = [];
    for (let k = 0; k < 90; k++) { const v = sums.get(iso(Date.parse(d) - k * DAY)); if (v != null) win.push(v); }
    if (win.length < 30) continue;
    out.set(d, clamp(Math.round(100 * sums.get(d) / Math.max(...win)), 0, 100));
  }
  return out;
}

// ---- Markets: Cboe VIX ----------------------------------------------------
async function markets() {
  const t = await get("https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv", "text");
  if (!t) throw new Error("empty VIX file");
  const lines = t.trim().split(/\r?\n/);
  let h = -1, iD = -1, iC = -1;
  for (let k = 0; k < Math.min(6, lines.length) && h < 0; k++) {
    const c = lines[k].split(",").map(s => s.trim().toUpperCase());
    const d = c.findIndex(x => x.includes("DATE")), cl = c.findIndex(x => x.includes("CLOSE"));
    if (d >= 0 && cl >= 0) { h = k; iD = d; iC = cl; }
  }
  if (h < 0) throw new Error("VIX columns not found");
  const out = new Map();
  for (const ln of lines.slice(h + 1)) {
    const c = ln.split(","), m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((c[iD] || "").trim()), v = parseFloat(c[iC]);
    if (m && isFinite(v)) out.set(`${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`, clamp(Math.round((v - 10) / 30 * 100), 0, 100));
  }
  return out;
}

// ---- Geomagnetic: NOAA SWPC Kp -------------------------------------------
function rowsOf(j) {
  if (!Array.isArray(j) || !j.length) return [];
  if (Array.isArray(j[0])) { const h = j[0].map(x => String(x).toLowerCase()); return j.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))); }
  return j.map(o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v])));
}
const utcOf = s => { s = String(s).replace(" ", "T"); const t = Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(s) ? s : s + "Z"); return isNaN(t) ? null : t; };
async function geomagnetic() {
  const base = "https://services.swpc.noaa.gov/products/";
  const [obs, fc] = await Promise.all([get(base + "noaa-planetary-k-index.json"), get(base + "noaa-planetary-k-index-forecast.json")]);
  const slots = new Map();
  for (const j of [fc, obs]) for (const r of rowsOf(j)) { // observed rows come last and win
    const t = utcOf(r.time_tag), kp = parseFloat(r.kp);
    if (t != null && isFinite(kp)) slots.set(t, kp);
  }
  const acc = new Map();
  for (const [t, kp] of slots) { const d = iso(t), a = acc.get(d) || [0, 0]; a[0] += kp; a[1]++; acc.set(d, a); }
  const out = new Map();
  for (const [d, [s, c]] of acc) if (c >= 6) out.set(d, clamp(Math.round(s / c / 9 * 100), 0, 100));
  if (!out.size) throw new Error("no Kp data");
  return out;
}

// ---- Lunar: computed ------------------------------------------------------
const SYN = 29.530588853, NEWMOON = Date.UTC(2000, 0, 6, 18, 14);
async function lunar() {
  const out = new Map();
  for (const d of dates) {
    const ph = ((((Date.parse(d + "T12:00:00Z") - NEWMOON) / DAY / SYN) % 1) + 1) % 1;
    out.set(d, Math.round(100 * (1 - Math.min(ph, Math.abs(ph - .5), 1 - ph) / .25)));
  }
  return out;
}

// ---- Merge ----------------------------------------------------------------
const old = JSON.parse(await readFile(FILE, "utf8").catch(() => '{"days":{}}'));
const days = old.days || {};
const fns = {trends: attention, markets, geomagnetic, lunar}, ids = Object.keys(fns), res = {};
let netOk = 0;
for (const id of ids) {
  try { res[id] = await fns[id](); if (id !== "lunar") netOk++; console.log(`${id}: ${res[id].size} dates`); }
  catch (e) { res[id] = new Map(); console.log(`::warning::${id} failed: ${e.message}`); }
}
if (!netOk) { console.error("No network source could be read. history.json left unchanged."); process.exit(1); }

const todayIso = iso(today), freezeBefore = iso(today - FREEZE_DAYS * DAY);
for (const d of dates) {
  const prev = days[d], fc = d > todayIso, s = {};
  for (const id of ids) {
    const nv = res[id].get(d) ?? null, ov = prev && prev.s && prev.s[id] != null ? prev.s[id] : null;
    s[id] = fc ? nv : nv == null ? ov : (ov != null && d <= freezeBefore ? ov : nv); // old observed days are frozen
  }
  if (ids.every(id => s[id] == null)) { delete days[d]; continue; }
  days[d] = {s, fc};
}
const keys = Object.keys(days).sort();
const body = keys.map(k => `  ${JSON.stringify(k)}:${JSON.stringify(days[k])}`).join(",\n");
await writeFile(FILE, `{\n"updated":${JSON.stringify(new Date().toISOString())},\n"sources":${JSON.stringify(SOURCES)},\n"days":{\n${body}\n}\n}\n`);
console.log(`history.json: ${keys.length} days`);
