// Shared helpers and statistics for the Jung-o-Meter job. Node 20+, no dependencies.
export const DAY = 864e5;
export const iso = t => new Date(t).toISOString().slice(0, 10);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const UA = `jung-o-meter/2.0 (+https://github.com/${process.env.GITHUB_REPOSITORY || "local"})`;

export function rng(seed) { // mulberry32, deterministic
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export async function get(url, as = "json", tries = 3, headers = {}) {
  let err;
  for (let k = 0; k < tries; k++) {
    try {
      const ac = new AbortController(), to = setTimeout(() => ac.abort(), 30000);
      const r = await fetch(url, {headers: {"User-Agent": UA, Accept: "*/*", ...headers}, signal: ac.signal});
      clearTimeout(to);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return as === "json" ? await r.json() : await r.text();
    } catch (e) { err = e; await sleep(1500 * (k + 1)); }
  }
  throw new Error(`${url.slice(0, 110)}: ${err && err.message}`);
}
export function rowsOf(j) { // NOAA style: array of arrays with a header row, or array of objects
  if (!Array.isArray(j) || !j.length) return [];
  if (Array.isArray(j[0])) { const h = j[0].map(x => String(x).toLowerCase()); return j.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))); }
  return j.map(o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v])));
}
export const utcOf = s => { s = String(s).replace(" ", "T"); const t = Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(s) ? s : s + "Z"); return isNaN(t) ? null : t; };
export const splitCsv = (t, sep = ",") => t.trim().split(/\r?\n/).map(l => l.split(sep).map(x => x.trim()));

// ---------- special functions ----------
export function lgamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + .5) * Math.log(t);
  let s = 1.000000000190015; for (const ci of c) s += ci / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}
function gser(a, x) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 1000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; } return sum * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
function gcf(a, x) {
  let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break; }
  return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}
export const gammaQ = (a, x) => x <= 0 ? 1 : x < a + 1 ? 1 - gser(a, x) : gcf(a, x);
export const gammaP = (a, x) => x <= 0 ? 0 : x < a + 1 ? gser(a, x) : 1 - gcf(a, x);
export const chi2sf = (x, k) => gammaQ(k / 2, x / 2);
export const lchoose = (n, k) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);

// ---------- p-value tools ----------
export function fisherP(ps) { let x = 0; for (const p of ps) x += -2 * Math.log(Math.max(p, 1e-300)); return {x, p: chi2sf(x, 2 * ps.length)}; }
export function sidak(p, m) { if (p >= 1) return 1; if (m <= 1) return p; return -Math.expm1(m * Math.log1p(-Math.max(p, 1e-300))); }
export const poissonTail = (k, lam) => k <= 0 ? 1 : lam <= 0 ? 0 : gammaP(k, lam);      // P(X >= k)
export function binomTail(k, n, q) {                                                        // P(X >= k)
  if (k <= 0) return 1; if (k > n) return 0; let s = 0;
  for (let i = k; i <= n; i++) s += Math.exp(lchoose(n, i) + i * Math.log(q) + (n - i) * Math.log1p(-q));
  return Math.min(1, s);
}
export function hyperTail(k, N, K, n) {                                                     // P(X >= k)
  let s = 0; for (let i = k; i <= Math.min(K, n); i++) s += Math.exp(lchoose(K, i) + lchoose(N - K, n - i) - lchoose(N, n));
  return Math.min(1, s);
}
// Empirical one- or two-sided p of series[date] against the trailing `look` days of the same series.
export function rankP(series, date, {tail = "hi", look = 365, minN = 30} = {}) {
  const x = series.get(date); if (x == null || !isFinite(x)) return null;
  const t0 = Date.parse(date); let n = 0, hi = 0, lo = 0;
  for (let k = 1; k <= look; k++) { const v = series.get(iso(t0 - k * DAY)); if (v == null || !isFinite(v)) continue; n++; if (v >= x) hi++; if (v <= x) lo++; }
  if (n < minN) return null;
  const up = (hi + 1) / (n + 1), dn = (lo + 1) / (n + 1);
  return tail === "hi" ? up : tail === "lo" ? dn : Math.min(1, 2 * Math.min(up, dn));
}

// ---------- phase concordance (Kuramoto order parameter) ----------
export function resultant(phis) { let c = 0, s = 0; for (const f of phis) { c += Math.cos(2 * Math.PI * f); s += Math.sin(2 * Math.PI * f); } return Math.hypot(c, s) / phis.length; }
const NULLS = new Map();
function nullR2(N) { // Monte Carlo null for R^2 with N independent uniform phases (seeded)
  if (!NULLS.has(N)) {
    const r = rng(7919 + N), n = 400000, a = new Float64Array(n);
    for (let i = 0; i < n; i++) { let c = 0, s = 0; for (let j = 0; j < N; j++) { const t = r() * 6.283185307179586; c += Math.cos(t); s += Math.sin(t); } a[i] = (c * c + s * s) / (N * N); }
    a.sort(); NULLS.set(N, a);
  }
  return NULLS.get(N);
}
export function phaseP(R, N) { // P(R' >= R) under independence; floor 1/(n+1)
  const a = nullR2(N), x = R * R - 1e-12; let lo = 0, hi = a.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < x) lo = mid + 1; else hi = mid; }
  return (a.length - lo + 1) / (a.length + 1);
}
export function bestSubset(phis, k) { // strongest concordant subset of size k, and the number of subsets searched
  const n = phis.length; let best = -1, bi = null; const idx = [];
  (function rec(start) {
    if (idx.length === k) { const R = resultant(idx.map(i => phis[i])); if (R > best) { best = R; bi = idx.slice(); } return; }
    for (let i = start; i < n; i++) { idx.push(i); rec(i + 1); idx.pop(); }
  })(0);
  return {R: best, idx: bi, count: Math.round(Math.exp(lchoose(n, k)))};
}
export function moonPhase(m, sun) { // m: moon state from its planet [x,y,z,vx,vy,vz], sun: Sun state from the same planet. 0 new, .5 full
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const r = m.slice(0, 3), v = m.slice(3), u = sun.slice(0, 3);
  const psi = Math.acos(clamp(dot(r, u) / (Math.hypot(...r) * Math.hypot(...u)), -1, 1));
  const waxing = dot(cross(u, r), cross(r, v)) > 0, f = psi / (2 * Math.PI);
  return Math.round((waxing ? f : 1 - f) * 1000) / 1000;
}

// ---------- digits ----------
// P(the most common last digit among n uniform random digits occurs >= m times)
export function digitP(n, m) {
  if (m <= 1) return 1;
  let poly = [1]; // (sum_{j<m} x^j/j!)^10 truncated at degree n
  const base = []; let f = 1; for (let j = 0; j < m && j <= n; j++) { if (j > 0) f *= j; base.push(1 / f); }
  for (let t = 0; t < 10; t++) { const nx = new Array(Math.min(n, poly.length + base.length - 1) + 1).fill(0); for (let i = 0; i < poly.length; i++) for (let j = 0; j < base.length && i + j <= n; j++) nx[i + j] += poly[i] * base[j]; poly = nx; }
  let nf = 1; for (let i = 2; i <= n; i++) nf *= i;
  const good = (poly[n] || 0) * nf / Math.pow(10, n);
  return clamp(1 - good, 1e-300, 1);
}

// ---------- permutation calibration of the Fisher statistic ----------
// cols: cluster -> historical p values. Draws each cluster independently from its own history.
export function permP(xObs, clusters, cols, rand, B = 2000) {
  let ge = 0;
  for (let b = 0; b < B; b++) { let x = 0; for (const c of clusters) { const col = cols.get(c); x += -2 * Math.log(Math.max(col[Math.floor(rand() * col.length)], 1e-300)); } if (x >= xObs) ge++; }
  return (ge + 1) / (B + 1);
}

export function byDay(times) { const m = new Map(); for (const t of times) m.set(iso(t), (m.get(iso(t)) || 0) + 1); return m; }
export const decode = t => String(t).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
export function rssItems(xml) { // minimal RSS/Atom reader: {title, date(ms), host}
  const out = [];
  for (const m of String(xml || "").matchAll(/<(item|entry)>([\s\S]*?)<\/\1>/g)) {
    const b = m[2], g = r => { const x = r.exec(b); return x ? decode(x[1]).trim() : ""; };
    const when = Date.parse(g(/<pubDate>([\s\S]*?)<\/pubDate>/) || g(/<published>([\s\S]*?)<\/published>/));
    const src = /<source[^>]*url="([^"]+)"/.exec(b), link = g(/<link>([\s\S]*?)<\/link>/);
    let host = ""; try { host = new URL(src ? src[1] : link).host; } catch (e) { /* no host */ }
    out.push({title: g(/<title>([\s\S]*?)<\/title>/), date: isFinite(when) ? when : null, host});
  }
  return out;
}
