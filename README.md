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

## Phenomena implemented

| Cluster | Tests | Source |
|---|---|---|
| phase | groups and subsets above, Laplace control | JPL Horizons |
| calendar | MM=DD, palindromic date, Friday 13th, day-of-year repdigit, Unix 1e8-second milestone, 2+ new years the same day (Chinese, Hebrew, Islamic), meteor-shower peak, coral-spawning window, eclipse day, solstice or equinox | computed, Horizons |
| attention | English topic basket; Synchronicity article in 8 languages (Fisher); GDELT news volume x2; Mastodon posts per hour | Wikimedia, GDELT, mastodon.social |
| space | Kp, sunspot number, solar wind speed, Bz | GFZ, NOAA SWPC, SILSO |
| flares | M and X flare count | NOAA SWPC (7-day feed, accumulates) |
| quakes | M5+ count, antipodal pairs | USGS |
| neo | close approaches under 0.05 au | JPL CNEOS |
| coincide | hours in which 2+ of quakes, flares and close approaches coincide | derived |
| markets | VIX, world-index sign concordance, joint extremity across assets, absorption ratio, Morck stock-return synchronicity | Cboe, Stooq |
| weather | pressure extremes and sign concordance across 20 cities | Open-Meteo |
| culture | Powerball consecutive-draw overlap, shared number-one song across 30 storefronts | data.ny.gov, Apple |
| digits | last-digit concordance among prices and counts | derived |

## Not implemented
No stable keyless machine endpoint was established, or the source needs a token: cosmic-ray neutron monitors (NMDB), Dst, F10.7, volcanic eruptions, power-grid frequency, internet outages (Cloudflare Radar), aircraft counts, sports scores, notable births and deaths, Google Trends, migration and phenology, Bluesky firehose, GDELT tone. Adding one is a function in `scripts/modules_data.mjs` returning `{tests: Map(date -> [{c, id, p}])}` plus a line in `ORDER` in `update.mjs`. A new cluster also needs an entry (color, pattern) in `CLUSTERS` in `index.html`.

## Verified and not verified
- **Tested** (`npm test`): the statistics (p-value uniformity under the null, exact checks, subset-search conservativeness, digit occupancy); the whole pipeline against mocked feeds of independent noise (200 days: mean 1.45 bits against 1.44 expected, 4% of days under p = .05); and detection of a planted alignment (Moon, Phobos and Deimos set to the same phase gives 72 to 94 jungs, nearly all from the phase cluster).
- **Not verified**: every live endpoint. The build sandbox could not reach them. Parsers follow documented formats and accept the NOAA array and object variants. On first run, each module that fails logs `::warning::<module> failed` in the Actions log, and its tests are simply absent. GDELT's `timespan` and resolution, GFZ's Kp API, the SILSO CSV path, Stooq symbols (`btc.v`, `^shc`, ...) and the Powerball dataset id are the likeliest to need adjusting.

## Caveats worth knowing
- Calibration is in-sample: the meter says how rare a day is against its own history, so a quiet history makes mild days look big.
- Planetary positions change slowly, so their p-values repeat from day to day.
- Calendar and flare modules accumulate: flares, solar wind, Mastodon and charts need about 12 days of stored history before they contribute.
- Forecast days include only what is computable ahead: phases, calendar, close approaches, Kp forecast, pressure forecast.
- Days count only when at least 3 clusters have data. Otherwise they show as a dotted ghost.

## Deploy
1. Replace the contents of the repo with this folder (keep `.github/`). Delete nothing from `history.json` by hand: legacy per-source entries are dropped on the first run.
2. Settings > Actions > General > Workflow permissions: Read and write. Settings > Pages: deploy from `main`, root.
3. Actions > **Update history** > **Run workflow**, backfill `365`. Wait a few minutes and open the run log: each module prints its test count, failures show as warnings.
4. Scheduled workflows in public repos are disabled after 60 days without repository activity. The job commits twice a day, but check the Actions tab if updates stop.

## Data credits
Wikimedia Foundation (pageviews, CC BY-SA), Cboe (VIX), Stooq, NOAA SWPC, GFZ Potsdam (Kp), SILSO (sunspots), USGS, NASA JPL Horizons and CNEOS, Open-Meteo, GDELT, mastodon.social, NY Open Data, Apple Marketing Tools. Check each provider's terms before commercial use.
