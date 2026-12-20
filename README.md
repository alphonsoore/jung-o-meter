# Jung-o-Meter

A meter of synchronized events. Static site, no database: a GitHub Action runs `scripts/update.mjs` twice a day and commits `history.json`; `index.html` reads it.

It is a joke, built as if it were real. The statistics are real and tested. What they measure is whether unrelated things line up more often than chance allows.

## How a day is scored

1. **Tests.** Each phenomenon yields a p-value: how surprising is today if nothing is related?
   - **Phase** (moons, planets): Kuramoto order parameter R across phases, against a seeded Monte Carlo null for independent phases.
   - **Level** (VIX, Kp, pageviews, ...): empirical rank against the series' own trailing 365 days.
   - **Co-movement and events**: sign concordance, absorption ratio, same-hour event coincidences (Poisson), antipodal quake pairs (Poisson), lottery overlap (hypergeometric), last-digit concordance (exact occupancy).
   - **Calendar**: rare-date predicates with base rates counted over 1900-2100.
2. **Clusters.** Tests that share a cause are grouped (12 clusters). Within a cluster only the strongest test counts, corrected for the number of tests run (Sidak, the look-elsewhere penalty).
3. **Combine.** Cluster p-values are combined with Fisher's method.
4. **Calibrate.** Once each cluster has 30+ days of history, the combined statistic is ranked by permutation: each cluster is drawn independently from its own history. This is the self-calibration. Before that the plain Fisher p is used.
5. **Unit.** jungs = 12 x bits of surprise (p = 2^-bits). 144 jungs = 12 bits = p of about 1 in 4096. A typical day is about 17 jungs.
6. Bands (Latent, Constellating, Numinous, Synchronistic) are percentile ranks over all recorded days, edges at 3/12, 8/12, 11/12, shown after 12 days.

### Phase concordance in detail
Phase of a moon = its illumination phase seen from its planet against the Sun (0 new, .5 full), from JPL Horizons vectors at 12:00 UTC. Tested groups: Moon + Phobos + Deimos; the four Galilean moons; six Saturnian moons; eight planetary longitudes (plus a conjunction count under 10 degrees); and the strongest concordant pair, triple and quadruple among 14 phases (13 moons plus the Carrington solar rotation), each corrected for the number of subsets searched.

### Controls (stored per day, not scored)
- `ctl`: Io - 3 Europa + 2 Ganymede (Laplace resonance), deviation from 180 degrees. Real data keeps it near 0. This is the one permanent true synchrony.
- `nc`: pure noise through the same combiner. Its mean should sit near 1.44 bits.

## Factors
See HANDOFF.md section 6 for the full table. Clusters: phase (slow clocks only), calendar, testimony, news, attention, echo, space, flares, quakes, neo, coincide, markets, weather, culture, digits.

## Verified and not verified
- Tested with mocks (`npm test`): statistics, whole pipeline on noise (calibration), planted alignment, every module runs without error.
- Not verified: every live endpoint. After the first run read `history.json` > `run.warnings`.

## Deploy
1. Replace the contents of the repo with this folder (keep `.github/`). Delete nothing from `history.json` by hand: legacy per-source entries are dropped on the first run.
2. Settings > Actions > General > Workflow permissions: Read and write. Settings > Pages: deploy from `main`, root.
3. Create an issue label named `report`. Actions > **Update history** > **Run workflow**, backfill `365`. Wait a few minutes and open the run log: each module prints its test count, failures show as warnings.
4. Scheduled workflows in public repos are disabled after 60 days without repository activity. The job commits twice a day, but check the Actions tab if updates stop.

## Data credits
Wikimedia Foundation (pageviews, CC BY-SA), Cboe (VIX), Stooq, NOAA SWPC, GFZ Potsdam (Kp), SILSO (sunspots), USGS, NASA JPL Horizons and CNEOS, Open-Meteo, GDELT, mastodon.social, NY Open Data, Apple Marketing Tools. Check each provider's terms before commercial use.
