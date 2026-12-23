import {rng} from "./lib.mjs";
// Phase concordance (Horizons) and calendar predicates.
import {DAY, iso, get, sleep, moonPhase, phaseP, resultant, bestSubset, sidak, binomTail} from "./lib.mjs";

const PLANETS = {mercury: "199", venus: "299", earth: "399", mars: "499", jupiter: "599", saturn: "699", uranus: "799", neptune: "899"};
const SYN = 29.530588853, NEWMOON = Date.UTC(2000, 0, 6, 18, 14);

async function hz(ctx, command, center) {
  const w = ctx.win;
  const q = new URLSearchParams({
    format: "text", COMMAND: `'${command}'`, OBJ_DATA: "'NO'", MAKE_EPHEM: "'YES'", EPHEM_TYPE: "'VECTORS'", CENTER: `'${center}'`,
    REF_PLANE: "'ECLIPTIC'", START_TIME: `'${w[0]} 12:00'`, STOP_TIME: `'${w[w.length - 1]} 12:00'`, STEP_SIZE: "'1 d'",
    VEC_TABLE: "'2'", CSV_FORMAT: "'YES'", OUT_UNITS: "'KM-S'"
  });
  const t = await get("https://ssd.jpl.nasa.gov/api/horizons.api?" + q, "text");
  const a = t ? t.indexOf("$$SOE") : -1, b = t ? t.indexOf("$$EOE") : -1;
  if (a < 0 || b < a) throw new Error(`Horizons ${command}@${center}: no ephemeris (${String(t).slice(0, 90).replace(/\s+/g, " ")})`);
  const out = new Map();
  for (const ln of t.slice(a + 5, b).trim().split(/\r?\n/)) {
    const c = ln.split(",").map(x => x.trim()), jd = parseFloat(c[0]), v = c.slice(2, 8).map(parseFloat);
    if (isFinite(jd) && v.length === 6 && v.every(isFinite)) out.set(iso((jd - 2440587.5) * DAY), v);
  }
  await sleep(250);
  return out;
}
const carrington = d => { const jd = Date.parse(d + "T12:00:00Z") / DAY + 2440587.5; return (((jd - 2398140.2270) / 27.2752316) % 1 + 1) % 1; };
const deg = r => r * 180 / Math.PI;

// Slow clocks only (period of days or more): a daily sample is a fair look at them. Fast moons are shown as icons, never scored.
const SLOW = ["luna", "ganymede", "callisto", "rhea", "titan", "iapetus", "titania", "oberon", "triton"];
function crossings(times, vals, step) { // instants at which a cyclic series (degrees) passes a multiple of `step`
  const out = [];
  for (let i = 1; i < vals.length; i++) {
    const a = vals[i - 1], b = vals[i]; if (a == null || b == null) continue;
    let d = b - a; if (d < -180) d += 360; if (d > 180) d -= 360; if (d === 0) continue;
    const lo = Math.min(a, a + d), hi = Math.max(a, a + d);
    for (let k = Math.ceil(lo / step); k * step <= hi; k++) { const f = (k * step - a) / d; if (f >= 0 && f <= 1) out.push(times[i - 1] + f * (times[i] - times[i - 1])); }
  }
  return out;
}
// most planets inside one 20 degree wedge; null = 8 uniform longitudes (seeded Monte Carlo)
export const maxAligned = L => Math.max(...L.map(a => L.filter(b => (b - a + 360) % 360 <= 20).length));
let TAIL = null;
function alignedP(k) {
  if (!TAIL) { const r = rng(88), n = 100000; TAIL = Array(10).fill(0); for (let i = 0; i < n; i++) { const m = maxAligned(Array.from({length: 8}, () => r() * 360)); for (let j = 0; j <= m; j++) TAIL[j] += 1 / n; } }
  return Math.min(1, Math.max(TAIL[k], 1e-5));
}
export async function astro(ctx) {
  const win = ctx.win, tests = new Map(), mOut = new Map(), ctl = new Map();
  const phi = new Map(win.map(d => [d, {}])), lon = new Map(win.map(d => [d, {}])), lat = new Map(), jl = new Map(win.map(d => [d, {}]));
  const sets = [
    {ctr: "500@399", moons: {luna: "301"}},
    {ctr: "500@499", moons: {phobos: "401", deimos: "402"}},
    {ctr: "500@599", moons: {io: "501", europa: "502", ganymede: "503", callisto: "504"}, lonKeys: ["io", "europa", "ganymede"]},
    {ctr: "500@699", moons: {rhea: "605", titan: "606", iapetus: "608"}},
    {ctr: "500@799", moons: {titania: "703", oberon: "704"}},
    {ctr: "500@899", moons: {triton: "801"}}
  ];
  for (const set of sets) {
    try {
      const sun = await hz(ctx, "10", set.ctr);
      for (const [key, cmd] of Object.entries(set.moons)) {
        const v = await hz(ctx, cmd, set.ctr);
        for (const d of win) {
          const m = v.get(d), s = sun.get(d); if (!m || !s) continue;
          phi.get(d)[key] = moonPhase(m, s);
          if (key === "luna") lat.set(d, deg(Math.asin(m[2] / Math.hypot(m[0], m[1], m[2]))));
          if (set.lonKeys && set.lonKeys.includes(key)) jl.get(d)[key] = deg(Math.atan2(m[1], m[0]));
        }
      }
    } catch (e) { ctx.warn("astro " + set.ctr + ": " + e.message); }
  }
  try {
    for (const [key, cmd] of Object.entries(PLANETS)) {
      const v = await hz(ctx, cmd, "500@10");
      for (const d of win) { const s = v.get(d); if (s) lon.get(d)[key] = ((deg(Math.atan2(s[1], s[0])) % 360) + 360) % 360; }
    }
  } catch (e) { ctx.warn("planets: " + e.message); }

  const pk = Object.keys(PLANETS);
  win.forEach((d, i) => {
    const P = phi.get(d), L = lon.get(d), T = [];
    const slow = SLOW.filter(k => P[k] != null).map(k => P[k]); slow.push(carrington(d));
    if (slow.length >= 6) T.push({c: "phase", id: "slow-clocks", p: phaseP(resultant(slow), slow.length)});
    if (pk.every(k => L[k] != null)) {
      T.push({c: "phase", id: "planets", p: phaseP(resultant(pk.map(k => L[k] / 360)), 8)});
      let k = 0; for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) { const dl = Math.abs(L[pk[a]] - L[pk[b]]); if (Math.min(dl, 360 - dl) < 10) k++; }
      T.push({c: "phase", id: "aligned", p: alignedP(maxAligned(pk.map(k => L[k])))});
      T.push({c: "phase", id: "conjunctions", p: binomTail(k, 28, 20 / 360)});
    }
    if (slow.length >= 6) for (const k of [2, 3, 4]) { const b = bestSubset(slow, k); T.push({c: "phase", id: "slow" + k, p: sidak(phaseP(b.R, k), b.count)}); }
    tests.set(d, T);
    const B = {sun: carrington(d)}; for (const k of SLOW) if (k !== "luna" && P[k] != null) B[k] = Math.round(P[k] * 1e4) / 1e4;
    mOut.set(d, {...(P.luna != null ? {l: P.luna} : {}), b: B});
    const J = jl.get(d);
    if (J.io != null && J.europa != null && J.ganymede != null) { // Laplace resonance control
      const x = ((J.io - 3 * J.europa + 2 * J.ganymede) % 360 + 360) % 360; ctl.set(d, Math.round(Math.abs(((x - 180 + 540) % 360) - 180) * 100) / 100);
    }
    const eclipse = P.luna != null && lat.has(d) ? Math.abs(lat.get(d)) < 1.6 && (P.luna < .02 || P.luna > .98 || Math.abs(P.luna - .5) < .02) : null;
    let season = null, cross = null; const pr = i ? lon.get(win[i - 1]) : null;
    if (pr && pr.earth != null && L.earth != null) { const a = Math.floor(((pr.earth + 180) % 360) / 45), b = Math.floor(((L.earth + 180) % 360) / 45); season = a !== b && b % 2 === 0; cross = a !== b && b % 2 === 1; }
    ctx.shared.astro.set(d, {eclipse, season, cross});
  });
  // clock events: quarter moons, exact planetary conjunctions and oppositions, solstices, equinoxes, cross-quarter days
  const ts = win.map(d => Date.parse(d + "T12:00:00Z")), ev = ctx.shared.events.astro;
  ev.push(...crossings(ts, win.map(d => phi.get(d).luna == null ? null : phi.get(d).luna * 360), 90));
  ev.push(...crossings(ts, win.map(d => lon.get(d).earth == null ? null : (lon.get(d).earth + 180) % 360), 45));
  for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) ev.push(...crossings(ts, win.map(d => { const L = lon.get(d); return L[pk[a]] == null || L[pk[b]] == null ? null : (L[pk[a]] - L[pk[b]] + 360) % 360; }), 180));
  return {tests, m: mOut, ctl};
}

// ---------------- calendar ----------------
const pad = n => String(n).padStart(2, "0");
const HISTORIC = new Set(["07-04", "11-11", "07-20", "04-15", "11-30", "04-21", "07-26", "06-06", "04-25", "12-15"]); // Jefferson and Adams, armistice, Apollo 11, Titanic, Twain, Jung, Pauli
const seqRun = s => /(0123|1234|2345|3456|4567|5678|6789|9876|8765|7654|6543|5432|4321|3210)/.test(s);
const METEORS = new Set(["01-03", "01-04", "04-22", "05-06", "08-12", "08-13", "10-21", "11-17", "12-13", "12-14", "12-22"]);
let FM = null;
const ny = () => FM || (FM = ["chinese", "hebrew", "islamic-civil"].map(c => new Intl.DateTimeFormat("en-u-ca-" + c, {day: "numeric", month: "numeric", timeZone: "UTC"})));
function isNewYear(f, t) { let m, d; for (const p of f.formatToParts(t)) { if (p.type === "month") m = p.value; if (p.type === "day") d = p.value; } return (m === "1" || m === "Tishri") && d === "1"; }
function flags(t) {
  const D = new Date(t), y = D.getUTCFullYear(), m = D.getUTCMonth() + 1, d = D.getUTCDate(), dow = D.getUTCDay();
  const doy = Math.round((t - Date.UTC(y, 0, 0)) / DAY), s = `${y}${pad(m)}${pad(d)}`, a = t / 1000;
  const ph = (((t + 12 * 36e5 - NEWMOON) / DAY / SYN) % 1 + 1) % 1;
  return {
    mmdd: m === d, palindrome: s === [...s].reverse().join(""), friday13: dow === 5 && d === 13, doyrep: doy === 111 || doy === 222 || doy === 333,
    unix: Math.floor(a / 1e8) !== Math.floor((a + 86399) / 1e8),
    newyears: ny().reduce((k, f) => k + (isNewYear(f, t) ? 1 : 0), 0) >= 2,
    meteor: METEORS.has(`${pad(m)}-${pad(d)}`),
    sequence: seqRun(s), mmddpalindrome: `${pad(m)}${pad(d)}` === [...`${pad(m)}${pad(d)}`].reverse().join(""), doy144: doy % 144 === 0, historic: HISTORIC.has(`${pad(m)}-${pad(d)}`),
    coral: m >= 10 && ph >= .5 + 3 / SYN && ph <= .5 + 6 / SYN
  };
}
let RATES = null;
function rates() { // empirical base rates over 1900-2100
  if (RATES) return RATES;
  const c = {}, N = Math.round((Date.UTC(2100, 0, 1) - Date.UTC(1900, 0, 1)) / DAY);
  for (let t = Date.UTC(1900, 0, 1); t < Date.UTC(2100, 0, 1); t += DAY) for (const [k, v] of Object.entries(flags(t))) if (v) c[k] = (c[k] || 0) + 1;
  RATES = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / N])); return RATES;
}
export async function calendar(ctx) {
  const R = rates(), tests = new Map();
  for (const d of ctx.win) {
    const f = flags(Date.parse(d)), T = [];
    for (const k of Object.keys(R)) T.push({c: "calendar", id: k, p: f[k] ? R[k] : 1});
    const a = ctx.shared.astro.get(d);
    if (a && a.eclipse != null) T.push({c: "calendar", id: "eclipse", p: a.eclipse ? 0.015 : 1});
    if (a && a.season != null) T.push({c: "calendar", id: "season", p: a.season ? 4 / 365.25 : 1});
    if (a && a.cross != null) T.push({c: "calendar", id: "cross-quarter", p: a.cross ? 4 / 365.25 : 1});
    tests.set(d, T);
  }
  return {tests, rates: R};
}
