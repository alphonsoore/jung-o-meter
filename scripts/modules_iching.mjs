// One cast per day: three coins, six lines, from the drand beacon round at 00:00 UTC.
import {createHash} from "node:crypto";
import {DAY, iso, get} from "./lib.mjs";
const GENESIS = 1595431050, PERIOD = 30;
// 18 coins (1 = heads) from the top bits of a hex string; three heads or tails make a changing line
export const coins = hex => (parseInt(hex.slice(0, 5), 16) >> 2).toString(2).padStart(18, "0");
export const lines = q => Array.from({length: 6}, (_, i) => 6 + [...q.slice(i * 3, i * 3 + 3)].filter(x => x === "1").length).join("");
const primary = c => [...c].map(x => +x % 2).join("");
const C6 = [1, 6, 15, 20, 15, 6, 1];
export const pChanging = k => C6.reduce((a, c, i) => i >= k ? a + c * 0.25 ** i * 0.75 ** (6 - i) : a, 0);
// P(at least m of 18 coins match by chance)
export const pMatch = m => { let c = 1, a = 0; for (let k = 0; k <= 18; k++) { if (k >= m) a += c; c = c * (18 - k) / (k + 1); } return Math.min(1, a / 2 ** 18); };
const AHEAD = 5;
export async function iching(ctx) {
  const tests = new Map(), ic = new Map(), iq = new Map(), fx = new Map(), beacon = new Map();
  const at = d => Date.parse(d + "T00:00:00Z"), shift = (d, n) => iso(at(d) + n * DAY);
  let fails = 0;
  const random = async d => { // the drand record published at 00:00 UTC of d
    if (!beacon.has(d) && fails < 3) try {
      const j = await get(`https://api.drand.sh/public/${Math.floor((at(d) / 1000 - GENESIS) / PERIOD) + 1}`);
      if (!/^[0-9a-f]{64}$/.test(j.randomness)) throw new Error("bad response");
      beacon.set(d, j.randomness);
    } catch (e) { fails++; ctx.warn("drand: " + e.message); }
    return beacon.get(d);
  };
  for (const d of [...Array.from({length: 7}, (_, i) => shift(ctx.win[0], i - 7)), ...ctx.win]) {
    if (d > ctx.todayIso) continue;
    let q = ctx.prev.get(d)?.iq;
    if (!q) { const r = await random(d); if (r) q = coins(r); }
    const c = q ? lines(q) : ctx.prev.get(d)?.ic;
    if (q) iq.set(d, q);
    if (c) ic.set(d, c);
  }
  // forecasts: cast once, AHEAD days before the date. The first run starts at today + AHEAD; later gaps are rebuilt.
  const made = [...ctx.prev].filter(([, v]) => v.fx).map(([d]) => d).sort(), start = made[0] || shift(ctx.todayIso, AHEAD);
  for (const d of ctx.win) {
    let f = ctx.prev.get(d)?.fx;
    if (!f && d >= start && d <= shift(ctx.todayIso, AHEAD)) { const r = await random(shift(d, -AHEAD)); if (r) f = coins(createHash("sha256").update(r + d).digest("hex")); }
    if (f) fx.set(d, f);
  }
  for (const d of ctx.win) {
    const c = ic.get(d); if (!c) continue;
    const past = Array.from({length: 7}, (_, i) => ic.get(shift(d, -i - 1))), q = iq.get(d), f = fx.get(d);
    const T = [{c: "iching", id: "changing", p: pChanging([...c].filter(x => x === "6" || x === "9").length)}];
    if (past.every(Boolean)) T.push({c: "iching", id: "recurrence", p: past.some(x => primary(x) === primary(c)) ? 1 - (63 / 64) ** 7 : 1});
    if (q && f) T.push({c: "iching", id: "forecast", p: pMatch([...q].filter((x, i) => x === f[i]).length)});
    tests.set(d, T);
  }
  return {tests, ic, iq, fx};
}
