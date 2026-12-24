// People talking, news echoes, cross-source recurrence, natural hazards.
// Each returns {tests: Map(date -> [{c, id, p}]), o?: Map(date -> {key: value})}. Snapshot feeds persist their values in `o`.
import {DAY, iso, get, sleep, rankP, fisherP, poissonTail, rssItems, byDay} from "./lib.mjs";

const addTest = (tests, d, t) => { if (t.p != null && isFinite(t.p)) { if (!tests.has(d)) tests.set(d, []); tests.get(d).push(t); } };
const prevO = (ctx, key) => { const m = new Map(); for (const [d, v] of ctx.prev) if (v && v.o && v.o[key] != null) m.set(d, v.o[key]); return m; };
const enc = encodeURIComponent;
const setO = (o, d, k, v) => o.set(d, {...(o.get(d) || {}), [k]: v});
const LEX = /synchronicit|coincidence|d[eé]j[aà] vu|uncanny|glitch in the matrix|angel number|11:11|meant to be|baader|frequency illusion/i;

// ============ testimony: people reporting coincidences, odd feelings ============
const PHRASES = ["synchronicity", "what a coincidence", "deja vu", "11:11", "glitch in the matrix", "angel number", "uncanny"];
async function bsky() {
  const since = new Date(Date.now() - DAY).toISOString(), authors = new Set(); let posts = 0;
  for (const q of PHRASES) {
    let cursor = "";
    for (let pg = 0; pg < 5; pg++) {
      const j = await get(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${enc('"' + q + '"')}&limit=100&sort=latest&since=${enc(since)}${cursor ? "&cursor=" + enc(cursor) : ""}`);
      if (!j || !j.posts || !j.posts.length) break;
      for (const p of j.posts) { posts++; authors.add(p.author && p.author.did); }
      cursor = j.cursor; if (!cursor) break;
    }
    await sleep(300);
  }
  return {posts, authors: authors.size};
}
async function mastodon() {
  let n = 0; const cut = Date.now() - DAY;
  for (const tag of ["synchronicity", "coincidence", "dejavu", "angelnumbers", "glitchinthematrix"]) {
    let maxId = "";
    for (let pg = 0; pg < 4; pg++) {
      const j = await get(`https://mastodon.social/api/v1/timelines/tag/${tag}?limit=40${maxId ? "&max_id=" + maxId : ""}`);
      if (!Array.isArray(j) || !j.length) break;
      let old = false; for (const x of j) { if (Date.parse(x.created_at) >= cut) n++; else old = true; }
      if (old) break; maxId = j[j.length - 1].id;
    }
  }
  return n;
}
async function hnCounts(q, fromSec) {
  const m = new Map();
  for (let pg = 0; pg < 6; pg++) {
    const j = await get(`https://hn.algolia.com/api/v1/search_by_date?query=${enc('"' + q + '"')}&tags=story&numericFilters=${enc("created_at_i>" + fromSec)}&hitsPerPage=1000&page=${pg}`);
    if (!j || !j.hits) break; for (const h of j.hits) { const d = iso(h.created_at_i * 1000); m.set(d, (m.get(d) || 0) + 1); }
    if (pg + 1 >= (j.nbPages || 1)) break;
  }
  return m;
}
async function seCounts(q, fromSec) {
  const m = new Map();
  for (let pg = 1; pg <= 5; pg++) {
    const j = await get(`https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=creation&q=${enc(q)}&site=psychology&pagesize=100&page=${pg}&fromdate=${fromSec}`);
    if (!j || !j.items) break; for (const x of j.items) { const d = iso(x.creation_date * 1000); m.set(d, (m.get(d) || 0) + 1); }
    if (!j.has_more) break; await sleep(200);
  }
  return m;
}
export async function testimony(ctx) {
  const tests = new Map(), o = new Map(), fromSec = Math.floor((ctx.today - 400 * DAY) / 1000), ranks = new Map();
  const tc = new Map(), log = (d, src, what, n) => { const r = tc.get(d) || tc.set(d, {}).get(d); (r[src] || (r[src] = {}))[what] = n; };
  const rank = (name, d, p) => { if (p != null) { if (!ranks.has(d)) ranks.set(d, []); ranks.get(d).push(p); addTest(tests, d, {c: "testimony", id: name, p}); } };
  // first-hand reports from visitors: GitHub issues labelled "report"
  const repo = process.env.GITHUB_REPOSITORY;
  if (repo && repo !== "local") {
    try {
      const h = {Accept: "application/vnd.github+json"}; if (process.env.GITHUB_TOKEN) h.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
      const j = await get(`https://api.github.com/repos/${repo}/issues?labels=report&state=all&per_page=100&since=${new Date(ctx.today - 120 * DAY).toISOString()}`, "json", 3, h);
      const cnt = byDay((Array.isArray(j) ? j : []).filter(x => !x.pull_request).map(x => Date.parse(x.created_at)));
      let s = 0, n = 0; for (let k = 1; k <= 90; k++) { s += cnt.get(iso(ctx.today - k * DAY)) || 0; n++; }
      const lam = Math.max(0.1, s / n);
      for (const d of ctx.win) if (d <= ctx.todayIso) { addTest(tests, d, {c: "testimony", id: "visitor-reports", p: poissonTail(cnt.get(d) || 0, lam)}); log(d, "Visitor reports", "reports", cnt.get(d) || 0); }
    } catch (e) { ctx.warn("github reports: " + e.message); }
  }
  // Bluesky and Mastodon: trailing 24 h snapshots, stored
  const bs = prevO(ctx, "bs"), ma = prevO(ctx, "ma");
  try { const r = await bsky(); bs.set(ctx.todayIso, r.authors); setO(o, ctx.todayIso, "bs", r.authors); log(ctx.todayIso, "Bluesky", "authors, 24 h", r.authors); } catch (e) { ctx.warn("bluesky: " + e.message); }
  try { const n = await mastodon(); ma.set(ctx.todayIso, n); setO(o, ctx.todayIso, "ma", n); log(ctx.todayIso, "Mastodon", "tagged #synchronicity #coincidence #dejavu #angelnumbers #glitchinthematrix, 24 h", n); } catch (e) { ctx.warn("mastodon: " + e.message); }
  for (const d of ctx.win) { rank("bluesky", d, rankP(bs, d, {tail: "hi", minN: 12})); rank("mastodon", d, rankP(ma, d, {tail: "hi", minN: 12})); }
  // X (optional): hourly counts of the same phrases, needs X_BEARER_TOKEN
  if (process.env.X_BEARER_TOKEN) {
    try {
      const q = '(synchronicity OR "what a coincidence" OR "deja vu" OR "11:11" OR "glitch in the matrix") -is:retweet lang:en';
      const j = await get(`https://api.x.com/2/tweets/counts/recent?query=${enc(q)}&granularity=day`, "json", 3, {Authorization: "Bearer " + process.env.X_BEARER_TOKEN});
      const xc = prevO(ctx, "xc"); for (const r of (j && j.data) || []) { const d = String(r.start).slice(0, 10); if (d < ctx.todayIso) { xc.set(d, r.tweet_count); setO(o, d, "xc", r.tweet_count); log(d, "X", "posts", r.tweet_count); } }
      for (const d of ctx.win) rank("x", d, rankP(xc, d, {tail: "hi", minN: 12}));
    } catch (e) { ctx.warn("x counts: " + e.message); }
  }
  // Hacker News stories and Stack Exchange psychology questions, with a year of daily history
  for (const [name, fn, list] of [["hn", hnCounts, ["synchronicity", "coincidence", "deja vu", "uncanny", "simulation theory"]], ["psych-se", seCounts, ["synchronicity", "coincidence", "deja vu", "frequency illusion", "uncanny"]]]) {
    try {
      const tot = new Map();
      for (const q of list) { const m = await fn(q, fromSec); for (const [d, v] of m) tot.set(d, (tot.get(d) || 0) + v); for (const d of ctx.win) if (d <= ctx.todayIso) log(d, name === "hn" ? "Hacker News stories" : "Psychology Stack Exchange questions", q, m.get(d) || 0); await sleep(300); }
      for (let t = ctx.today - 400 * DAY; t <= ctx.today; t += DAY) if (!tot.has(iso(t))) tot.set(iso(t), 0);
      for (const d of ctx.win) if (d <= ctx.todayIso) rank(name, d, rankP(tot, d, {tail: "hi", minN: 60}));
    } catch (e) { ctx.warn(name + ": " + e.message); }
  }
  // do independent platforms spike together?
  for (const [d, ps] of ranks) if (ps.length >= 3) addTest(tests, d, {c: "testimony", id: "platforms-agree", p: fisherP(ps).p});
  return {tests, o, tc};
}

// ============ news: coverage of coincidence vocabulary ============
async function gdelt(q) {
  await new Promise(r => setTimeout(r, process.env.GITHUB_ACTIONS ? 6000 : 0)); // GDELT rate limit
  const j = await get(`https://api.gdeltproject.org/api/v2/doc/doc?query=${enc(q)}&mode=timelinevol&timespan=12m&format=json`);
  const sum = new Map(), cnt = new Map();
  for (const s of (j && j.timeline) || []) for (const x of s.data || []) { const t = String(x.date), d = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`; sum.set(d, (sum.get(d) || 0) + x.value); cnt.set(d, (cnt.get(d) || 0) + 1); }
  for (const [d, v] of sum) sum.set(d, v / cnt.get(d));
  return sum;
}
export async function news(ctx) {
  const tests = new Map(), o = new Map();
  for (const q of ['"coincidence"', '"synchronicity"', '("deja vu" OR uncanny OR "glitch in the matrix")']) {
    try { const s = await gdelt(q); for (const d of ctx.win) addTest(tests, d, {c: "news", id: "gdelt " + q.slice(0, 18), p: rankP(s, d, {tail: "hi", minN: 60})}); } catch (e) { ctx.warn("gdelt: " + e.message); }
    await sleep(5500);
  }
  // Google News RSS: articles per day and how many outlets carry them (7-day feed, stored)
  try {
    const cnt = prevO(ctx, "gn"), dom = prevO(ctx, "gnd"), perDay = new Map(), hosts = new Map();
    for (const q of ["synchronicity", "coincidence", '"deja vu"']) {
      for (const it of rssItems(await get(`https://news.google.com/rss/search?q=${enc(q + " when:7d")}&hl=en-US&gl=US&ceid=US:en`, "text"))) {
        if (it.date == null) continue; const d = iso(it.date); perDay.set(d, (perDay.get(d) || 0) + 1); (hosts.get(d) || hosts.set(d, new Set()).get(d)).add(it.host);
      }
      await sleep(400);
    }
    for (const [d, n] of perDay) if (d < ctx.todayIso || d === ctx.todayIso) { cnt.set(d, n); dom.set(d, hosts.get(d).size); setO(o, d, "gn", n); setO(o, d, "gnd", hosts.get(d).size); }
    for (const d of ctx.win) { addTest(tests, d, {c: "news", id: "gnews", p: rankP(cnt, d, {tail: "hi", minN: 12})}); addTest(tests, d, {c: "news", id: "gnews-outlets", p: rankP(dom, d, {tail: "hi", minN: 12})}); }
  } catch (e) { ctx.warn("google news: " + e.message); }
  // live Wikipedia editing about the vocabulary
  try {
    const j = await get("https://en.wikipedia.org/w/api.php?action=query&list=recentchanges&rclimit=500&rcprop=title%7Ccomment&format=json&origin=*");
    const wrc = prevO(ctx, "wrc"), rc = (j && j.query && j.query.recentchanges) || [];
    if (rc.length > 100) { const n = rc.filter(r => LEX.test(r.title + " " + (r.comment || ""))).length; wrc.set(ctx.todayIso, n); setO(o, ctx.todayIso, "wrc", n); }
    for (const d of ctx.win) addTest(tests, d, {c: "news", id: "wiki-edits", p: rankP(wrc, d, {tail: "hi", minN: 12})});
  } catch (e) { ctx.warn("wiki recent changes: " + e.message); }
  return {tests, o};
}

// ============ echo: the same term or name surfacing in unrelated sources ============
const STOP = new Set("this that with from what when your about after before will says here more over into have been were they them than then just like also some only most such very much many news live video photo watch today report update first could would should their there which while where being other through under again between during against says said what's how why who does into than year years week back make made takes take need want gets going after".split(" "));
const termsOf = t => { const s = new Set(); for (const m of String(t).matchAll(/\b[A-Z][a-zA-Z]{3,}\b|\b\d{4,}\b/g)) { const w = m[0].toLowerCase(); if (!STOP.has(w)) s.add(w); } return s; };
async function wikiTop(lang, d) { const [y, m, dd] = d.split("-"); const j = await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${lang}.wikipedia/all-access/${y}/${m}/${dd}`); const a = j && j.items && j.items[0] && j.items[0].articles; return (a || []).slice(0, 100).map(x => x.article.replaceAll("_", " ")).filter(t => !/^(Main Page|Special:|Wikipedia:|Spécial:|Hauptseite|Wikipédia|Spezial:|Portada|Portal:|Help:)/.test(t)); }
export async function echo(ctx) {
  const tests = new Map(), o = new Map(), corp = [];
  const add = (name, titles) => { if (titles && titles.length >= 10) corp.push({name, terms: titles.map(termsOf)}); };
  const tryf = async (name, f) => { try { add(name, await f()); } catch (e) { ctx.warn("echo " + name + ": " + e.message); } };
  await tryf("hn", async () => { const ids = ((await get("https://hacker-news.firebaseio.com/v0/topstories.json")) || []).slice(0, 30); const out = []; for (const id of ids) { const it = await get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`); if (it && it.title) out.push(it.title); } return out; });
  await tryf("gnews", async () => rssItems(await get("https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en", "text")).map(x => x.title));
  await tryf("bbc", async () => rssItems(await get("https://feeds.bbci.co.uk/news/rss.xml", "text")).map(x => x.title));
  await tryf("wiki", async () => wikiTop("en", iso(ctx.today - DAY)));
  await tryf("tags", async () => { const j = await get("https://mastodon.social/api/v1/trends/tags?limit=20"); return (Array.isArray(j) ? j : []).map(x => "#" + String(x.name).replace(/^./, c => c.toUpperCase()) + " Tag"); });
  await tryf("arxiv", async () => { const out = []; for (const c of ["cs.AI", "physics.gen-ph", "math.HO", "q-bio.NC", "econ.GN"]) { for (const it of rssItems(await get(`https://export.arxiv.org/api/query?search_query=cat:${c}&sortBy=submittedDate&sortOrder=descending&max_results=40`, "text"))) out.push(it.title); await sleep(3200); } return out; });
  if (corp.length >= 3) {
    const seen = new Map(); for (const c of corp) for (const ts of c.terms) for (const t of ts) { const sset = seen.get(t) || seen.set(t, new Set()).get(t); sset.add(c.name); }
    const shared = [...seen].filter(([, s]) => s.size >= 3).length;
    const er = prevO(ctx, "er"); er.set(ctx.todayIso, shared); setO(o, ctx.todayIso, "er", shared);
    for (const d of ctx.win) addTest(tests, d, {c: "echo", id: "shared-terms", p: rankP(er, d, {tail: "hi", minN: 12})});
  } else ctx.warn("echo: fewer than 3 text sources readable");
  // the same article trending in several language editions
  try {
    const xl = prevO(ctx, "xl"), days = ctx.win.filter(d => d < ctx.todayIso).slice(-30);
    for (const d of days) { if (xl.has(d)) continue; const [a, b, c] = [await wikiTop("en", d), await wikiTop("de", d), await wikiTop("fr", d)]; if (a.length && b.length && c.length) { const sb = new Set(b), sc = new Set(c); const n = a.filter(t => sb.has(t) || sc.has(t)).length; xl.set(d, n); setO(o, d, "xl", n); } await sleep(150); }
    for (const d of ctx.win) addTest(tests, d, {c: "echo", id: "language-overlap", p: rankP(xl, d, {tail: "hi", minN: 12})});
  } catch (e) { ctx.warn("language overlap: " + e.message); }
  return {tests, o};
}

// ============ archives: new items about the vocabulary ============
export async function archives(ctx) {
  const tests = new Map();
  try {
    const j = await get(`https://archive.org/advancedsearch.php?q=${enc('title:(synchronicity OR coincidence OR "deja vu" OR uncanny)')}&fl%5B%5D=publicdate&rows=1000&output=json&sort%5B%5D=publicdate+desc`);
    const docs = (j && j.response && j.response.docs) || [], c = byDay(docs.map(x => Date.parse(x.publicdate)).filter(isFinite));
    if (docs.length > 100) { const oldest = iso(Math.min(...docs.map(x => Date.parse(x.publicdate)))); for (let t = ctx.today - 400 * DAY; t <= ctx.today; t += DAY) if (iso(t) >= oldest && !c.has(iso(t))) c.set(iso(t), 0); for (const d of ctx.win) if (d <= ctx.todayIso) addTest(tests, d, {c: "culture", id: "archive-org", p: rankP(c, d, {tail: "hi", minN: 30})}); }
  } catch (e) { ctx.warn("archive.org: " + e.message); }
  try {
    const items = rssItems(await get("https://export.arxiv.org/api/query?search_query=all:coincidence+OR+all:synchronicity+OR+all:recurrence&sortBy=submittedDate&sortOrder=descending&max_results=300", "text")), c = byDay(items.map(x => x.date).filter(x => x != null));
    if (items.length > 50) { const oldest = iso(Math.min(...items.map(x => x.date).filter(x => x != null))); for (let t = Date.parse(oldest); t <= ctx.today; t += DAY) if (!c.has(iso(t))) c.set(iso(t), 0); for (const d of ctx.win) if (d <= ctx.todayIso) addTest(tests, d, {c: "culture", id: "arxiv", p: rankP(c, d, {tail: "hi", minN: 30})}); }
  } catch (e) { ctx.warn("arxiv: " + e.message); }
  return {tests};
}

// ============ natural hazards (event stream for coincidences) ============
export async function hazards(ctx) {
  const tests = new Map(), j = await get("https://eonet.gsfc.nasa.gov/api/v3/events?status=all&days=400&limit=2000");
  if (!j || !Array.isArray(j.events)) throw new Error("no EONET events");
  const times = []; for (const e of j.events) for (const g of e.geometry || []) { const t = Date.parse(g.date); if (isFinite(t) && t <= ctx.today + DAY) times.push(t); }
  ctx.shared.events.eonet.push(...times);
  const c = byDay(times); for (let t = ctx.today - 400 * DAY; t <= ctx.today; t += DAY) if (!c.has(iso(t))) c.set(iso(t), 0);
  for (const d of ctx.win) if (d <= ctx.todayIso) addTest(tests, d, {c: "quakes", id: "hazard-count", p: rankP(c, d, {tail: "hi", minN: 60})});
  ctx.shared.eonetSeries = c;
  return {tests};
}
