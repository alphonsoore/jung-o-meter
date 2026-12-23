// One cast per day: three coins, six lines, from the drand beacon round at 00:00 UTC.
import {DAY, iso, get} from "./lib.mjs";
const GENESIS = 1595431050, PERIOD = 30;
export const lines = hex => Array.from({length: 6}, (_, i) => { const n = parseInt(hex.slice(0, 5), 16) >> (17 - i * 3); return 6 + [2, 1, 0].reduce((a, b) => a + ((n >> b) & 1), 0); }).join("");
const primary = c => [...c].map(x => +x % 2).join("");
const C6 = [1, 6, 15, 20, 15, 6, 1];
export const pChanging = k => C6.reduce((a, c, i) => i >= k ? a + c * 0.25 ** i * 0.75 ** (6 - i) : a, 0);
export async function iching(ctx) {
  const tests = new Map(), ic = new Map(), t0 = Date.parse(ctx.win[0] + "T00:00:00Z");
  const all = [...Array.from({length: 7}, (_, i) => iso(t0 - (7 - i) * DAY)), ...ctx.win];
  let fails = 0;
  for (const d of all) {
    if (d > ctx.todayIso) continue;
    let c = ctx.prev.get(d)?.ic;
    if (!c && fails < 3) try {
      const round = Math.floor((Date.parse(d + "T00:00:00Z") / 1000 - GENESIS) / PERIOD) + 1;
      const j = await get(`https://api.drand.sh/public/${round}`);
      if (!/^[0-9a-f]{64}$/.test(j.randomness)) throw new Error("bad response");
      c = lines(j.randomness);
    } catch (e) { fails++; ctx.warn("drand: " + e.message); }
    if (c) ic.set(d, c);
  }
  for (const d of ctx.win) {
    const c = ic.get(d); if (!c) continue;
    const t = Date.parse(d + "T00:00:00Z"), past = Array.from({length: 7}, (_, i) => ic.get(iso(t - (i + 1) * DAY)));
    const T = [{c: "iching", id: "changing", p: pChanging([...c].filter(x => x === "6" || x === "9").length)}];
    if (past.every(Boolean)) T.push({c: "iching", id: "recurrence", p: past.some(x => primary(x) === primary(c)) ? 1 - (63 / 64) ** 7 : 1});
    tests.set(d, T);
  }
  return {tests, ic};
}
