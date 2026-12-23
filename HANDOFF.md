# Jung-o-Meter: handoff for a new chat

Upload `jung-o-meter-site.zip` to the new chat and unzip it into a working folder (uploads are read-only). Read this file first.

## 1. Concept
A deliberately tongue-in-cheek, weather-style site that reports a daily "synchronicity" reading in a made-up unit, the jung, with 5 days of history and a 5-day forecast. It is built as if real: the goal is to measure whether the world produced more meaningful coincidence than chance allows (independent events lining up, the same pattern surfacing in unrelated places, people reporting uncanny moments), and to answer "is it just me, or is something recurring today/yesterday?" and "is tomorrow a synchronicity risk?". It stays a joke; every attempt is made to legitimise it.

## 2. User preferences (apply in every reply)
- Account preferences: terse, no "I", no "you", no addressing or commenting on the user, no padding, no human attributes for the model. Singular unknown sex: "his or her".
- No fabricated data, ever. Unknown or missing = dotted ghost, never an invented value, never the words "partial data" or "no data".
- Does not want excessive testing: make the change, provide the file. One smoke run is enough. Plan-then-approve was requested for large redesigns; small changes: just do them.
- Design taste: stark, sharp, elegant, iconographic. Bold colors and block arrows kept; borders are fine hairlines; no blur, no soft edges, no anti-aliasing or font smoothing, no translucency; everything fits one screen with no page scroll.
- Esoteric but real: scales based on triads and tetrads (twelfths), repeated digits marked with triangle/square glyphs with no explanation, no keys or indexes explaining arrows or glyphs.
- Deliverable format: files via present_files; the site is shipped as `jung-o-meter-site.zip` (rebuild it after every change). Say which files changed.

## 3. Sandbox facts
- Network from bash is blocked except package hosts; every live API is unreachable. Test with mocks only (`test/mock-feeds.mjs`). All live endpoints are therefore UNVERIFIED until a real run.
- Background servers die between bash calls: start `python3 -m http.server` and run playwright in the same command. Playwright (python) with Chromium works for screenshots. Do not screenshot more than needed.
- Python heredoc edits of `index.html` work well; assert each replacement. Past bugs: a regex `\.read` also matched `.ready`; a `//` comment appended mid-line swallowed the rest of the line; `all:unset` overrides the `hidden` attribute (add `[hidden]{display:none}`); a replacement that ran to the next `function` removed a `var` line in between.
- Node 22 locally; GitHub runner uses Node 22 with actions v5.

## 4. Repo layout
```
index.html                 page (single file, no deps)
history.json               data written by the job, read by the page
scripts/update.mjs         orchestrator + scoring + writer
scripts/lib.mjs            fetch helper, statistics, RSS reader
scripts/modules_astro.mjs  Horizons phases, clock events, calendar predicates
scripts/modules_data.mjs   attention (Wikipedia), space, seismic, neo, coincide, markets, weather, culture, digits
scripts/modules_voices.mjs testimony, news, echo, archives, hazards
test/                      stats.test.mjs, e2e.test.mjs (null calibration), aligned.test.mjs (planted alignment), mock feeds
.github/workflows/update.yml   cron 00:07, 06:07, 12:07, 18:07 UTC + manual (input: backfill days)
.github/ISSUE_TEMPLATE/report.yml   visitor reports (label "report" must exist in the repo)
README.md, HANDOFF.md, package.json (`npm test`)
```
Hosting: public GitHub repo, Pages from `main` root. No database. The job commits `history.json`.

## 5. Scoring (scripts/update.mjs, lib.mjs)
1. Each module returns tests `{c: cluster, id, p}` per date (p-value under "no relation").
2. Per cluster: `p_c = sidak(min p, number of tests)` (look-elsewhere correction).
3. Clusters combined by Fisher: X = -2 sum ln p_c. A day needs >= 3 clusters (MIN_CLUSTERS) else `j: null` (ghost).
4. Permutation calibration (`permP`, B=2000): each cluster drawn independently from its own history (`cp` of past non-forecast days, >= 30 values per cluster, MIN_PERM). Final P = permutation p; before enough history, plain Fisher p. Calibration is in-sample by design (self-calibrating); slightly conservative on short histories (mock: 1.26 mean bits at 120 days, 1.45 at 200).
5. bits = -log2 P; jungs = round(12 * bits), clamp 0..144 (144 = p of 1 in 4096). Typical day about 17 jungs.
6. Jungs split across clusters by -ln p_c (largest remainder) into `c`, used for the arrow field.
7. Days: window = today-10 .. today+5 (backfill extends back). A score computed on or after its date is frozen once the date is past. Legacy entries with `s` and no `j` are dropped. `fc` = date > today (display ignores it; the date decides).
8. Controls (stored, not scored): `ctl` = Laplace resonance deviation (should be near 0 on real data); `nc` = pure noise through the combiner (mean ~1.44 bits).
9. Null-value convention: a missing source yields no test; never a value.

### Stored day record
`{"fc":bool,"j":int|null,"k":clusters,"c":{cluster:jungs},"cp":{cluster:p},"pf":fisher p,"pp":perm p,"nc":x,"m":{"l":moon,"p":phobos,"d":deimos phase 0..1},"ctl":deg,"o":{raw snapshots}}`. Top level: `updated`, `unit`, `run` (`tests` per module, `warnings`: read this first to see which factors failed), `days`.
`o` keys (accumulating feeds, need ~12 days before they score): kp, sw, bz, fl, bs, ma, xc, gn, gnd, wrc, er, xl, ch.

## 6. Clusters and tests
Rule: a factor is admitted only if it detects testimony, simultaneity or recurrence with a stated independence null; pure activity levels were demoted. Level tests use empirical rank vs the series' own trailing 365 days (`rankP`).

| Cluster | Tests (ids) | Source / null |
|---|---|---|
| phase | slow-clocks (N-body Kuramoto R), planets, conjunctions, slow2/3/4 (best subset, Sidak over subsets) | JPL Horizons, Monte Carlo null for uniform phases. Slow bodies only: Moon, Ganymede, Callisto, Rhea, Titan, Iapetus, Titania, Oberon, Triton, Carrington rotation |
| calendar | mmdd, palindrome, friday13, doyrep, unix (1e8 s), newyears (2+ calendars), meteor, coral, sequence, mmddpalindrome, doy144, historic (curated dates), eclipse, season, cross-quarter | empirical base rates 1900-2100, constants for astro flags |
| testimony | visitor-reports (GitHub issues "report", Poisson), bluesky (distinct authors, 24 h), mastodon (24 h), x (optional, needs X_BEARER_TOKEN), hn, psych-se, platforms-agree (Fisher) | rank vs own history; snapshots stored |
| news | gdelt x3, gnews, gnews-outlets, wiki-edits | |
| attention | wiki-en basket, wiki-intl (Synchronicity in 8 languages, Fisher) | Wikimedia |
| echo | shared-terms (term in >= 3 of 6 unrelated text sources the same day), language-overlap (en/de/fr top-100) | rank vs history |
| space | kp, sunspots, wind, bz | GFZ, NOAA SWPC, SILSO |
| flares | M/X flare count | SWPC 7-day feed, accumulates |
| quakes | quake-count, antipodal (Poisson), hazard-count (EONET) | USGS, NASA EONET |
| neo | close approaches < 0.05 au | CNEOS |
| coincide | same-block: 6-hour blocks where >= 2 of 6 event streams fire (quakes, close approaches, flares, EONET, market jumps, astro clock events) vs Poisson from rates | derived |
| markets | vix, sign-concordance, joint-extremity, absorption, synchronicity-morck | Cboe (FRED backup), Stooq (+FRED twins) |
| weather | pressure-extremes, pressure-sign over 20 cities | Open-Meteo |
| culture | powerball (hypergeometric), charts (Apple #1 across 30 storefronts), archive-org, arxiv | |
| digits | last-digit concordance among prices and counts (exact occupancy) | derived |

Astro clock events (feed `coincide`): quarter moons, exact planetary conjunctions/oppositions (daily samples, linear interpolation), equinoxes/solstices/cross-quarter days.

Decisions: no hand weights (p-values + clusters + permutation replace weighting); low-data days simply have fewer clusters, ghosted below 3. Phobos/Deimos/Io/Europa/Mimas etc. are NOT scored (period under 2 days, a daily sample is arbitrary); Phobos and Deimos phases survive as display icons only. Gemini's factor list (a YAML registry) was adopted except pure keyword-count scoring: keyword hits feed only rank tests; Open Library and "observed_history_recurrence" (annual echo of own history) are not built; excluded by that file: weather, air quality, tides, quakes, FEMA (quakes/weather were kept because they serve simultaneity tests).

## 7. Page (index.html)
- Single screen, CSS grid, no scroll. Landscape: thermometer column | hero (jung number, square letter label, change arrow, 3 moon icons) / 11-day strip / chart + arrow field. Portrait stacks. Top color band and bottom legend are mirrored (4 equal band colors).
- Bands (percentile rank over all recorded days, edges 3/12, 8/12, 11/12; shown after 12 days): Latent (blue), Constellating (green), Numinous (yellow), Synchronistic (red). The hero label is a square with only the first letter.
- Scales: range snapped to multiple of 12, marks at twelfths; thirds marked with triangles, quarters with squares (thermometer and chart).
- Repeated digits (22, 77, 111) show a triangle (pair) or square containing triangle (triple), colored and patterned by digit, near the thermometer and in the strip cell.
- Arrows: direction = sign of day-over-day change; color = cluster that moved most; notches = size (1 under 6, 2 under 14, 3 beyond); diamond at tail = convergence (3+ clusters moved, all same way); yellow flat = within 2 jungs. No key is shown.
- Arrow field ("what drives the day"): one black/white pattern-filled arrow per jung per cluster (15 patterns, `CLUSTERS` in the script); unknown clusters are dotted ghost arrows.
- Moon icons: Moon (plain), Phobos (square frame), Deimos (triangle frame). Unknown = dotted ghost.
- Ghosts: unknown number, band, bars, legend before calibration, chart gaps (dotted bridge). Strip bar for forecast days is hatched.
- Diagnose button opens a pop-up listing, for today, which factors arrived and which did not with the reason (data from `history.json` > `diag`, written by the job from the `EXPECT` registry in update.mjs; also shows `run.warnings`). Calendar button opens a small pop-up with every recorded date colored by band (hatched = forecast); clicking selects the day (also updates the main view if inside the window). Report button (only on `user.github.io/repo`) opens the issue form.
- No anti-aliasing: `-webkit-font-smoothing:none`, `shape-rendering:crispEdges`, solid `color-mix` instead of opacity. Browsers cannot disable glyph smoothing everywhere (known limit).
- Key script names: `CLUSTERS`, `HIST` (date -> record), `dayJ`, `share`, `recalibrate`, `band`, `setScale`, `marks`, `drawThermo`, `drawStrip`, `drawChart`, `select`, `moveOf`, `patArrow`, `phaseSvg`, `repeatGlyph`, `buildCal`, `loadHistory`. Dates are UTC; the window is 5 days back, today, 5 ahead.

## 8. Open items and next steps
1. First real run: open the Actions log and `history.json` -> `run.warnings`; fix failing endpoints. Likeliest: Bluesky search (may require auth), GDELT timespan/format, GFZ Kp, SILSO path, Stooq (403 seen from runner for `^shc`, now dropped; others may follow, FRED is the fallback), Powerball dataset id, Mastodon pagination, Wikimedia top endpoint, Google News RSS parsing, X (optional).
2. "Today is blank" earlier came from the display rule hiding a record still flagged forecast; fixed (date decides). Today still has fewer clusters than yesterday until lagging feeds arrive; cron now runs shortly after 00:00 UTC.
3. Not built: annual same-date echo of the meter's own history (needs a year of data), Open Library, GDELT tone, NMDB cosmic rays, Dst, F10.7, power grid, outages, aircraft, sports, notable births/deaths, Google Trends, Bluesky firehose.
4. Possible: per-day coverage display (currently hidden by design), recency weighting, an optional "risk of tomorrow" readout (the forecast already uses only computable factors: phases, calendar, close approaches, Kp forecast, pressure forecast, astro clock events).
5. Setup the user must do: create issue label `report`; optional secret `X_BEARER_TOKEN` (X counts API, about $0.005 per request); Settings > Actions > permissions Read and write; run workflow with backfill 365 once.
6. Run time: daily about 2-4 minutes; backfill 365 longer (GDELT, arXiv, Stooq sleeps are deliberate).
- Past scores computed on or after their date are frozen. Diagnostics are stored per day (`dg`).
- Clusters with under 30 stored values do not score (scores carry `v: 2`; older ones are rescored if inside the run window). Stooq dropped (403), FRED only.
