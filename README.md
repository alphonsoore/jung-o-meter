# Jung-o-Meter

Static site. No database. A GitHub Action reads four public sources twice a day and commits `history.json`. The page loads that file and calibrates itself against every recorded day.

## Deploy

1. Create a public GitHub repo and upload this folder's contents (keep `.github/`).
2. Settings > Actions > General > Workflow permissions: **Read and write**.
3. Settings > Pages > Deploy from branch: `main`, folder `/ (root)`.
4. Run the job once by hand so the page has history to start with:
   1. Open the repo's **Actions** tab (top menu). If a button asks to enable workflows, click it.
   2. In the left list, click **Update history**.
   3. Click **Run workflow** (right side, above the list of runs). A small box opens.
   4. In the field "Days of history to backfill", type `365`, then click the green **Run workflow** button in the box.
   5. Wait 1 to 2 minutes and refresh. A green check means done, and `history.json` in the repo now holds about a year of days.

   Why: the page calibrates against recorded days and needs at least 12. Without this run, the site shows "No data" until two weeks pass. After this one run, the job repeats on its own twice a day. The backfill covers attention, VIX and lunar. Geomagnetic only goes back about a week.
5. After the first scheduled run, confirm the live site's `history.json` shows a new `updated` time. If Pages does not redeploy after the bot commit, trigger a Pages build or use a personal access token for the push.

## Sources (all free, no keys)

| id | Reads | Forecast |
|---|---|---|
| trends | English Wikipedia daily human views: Synchronicity, Coincidence, Déjà vu, Carl Jung, vs trailing 90-day peak | none, one-day lag |
| markets | Cboe VIX close, 10 maps to 0, 40 to 100 | none, trading days only |
| geomagnetic | NOAA SWPC planetary Kp, daily mean | NOAA 3-day forecast |
| lunar | Closeness to new or full moon, computed | every day |
| moons (indicator only) | Phobos and Deimos phase from NASA JPL Horizons, Mars-centred vectors | every day in the window |

Google Trends is not used: no stable free official feed. Wikipedia attention is the substitute.

## Behaviour

- All days are UTC.
- A source that cannot be read leaves `null`. Nothing is estimated or filled in.
- Observed days older than 3 days are frozen. Recent days are refreshed each run.
- Jungs = 1.44 × weighted source score (so 100 = 144 jungs), weights renormalised over sources present.
- Days with fewer than 3 of 4 sources, and anything unknown, are drawn as dotted ghosts and excluded from calibration. No "partial data" text is shown.
- Bands are percentile ranks over all recorded days, edges at 3/12, 8/12 and 11/12, shown after 12 days. A plateau reads mid-range, a new extreme becomes the top.
- Scales are built on twelfths of the range (range snapped to a multiple of 12): thirds are marked with triangles, quarters with squares.
- Repeated digits (22, 77, 111) get a triangle (pairs) or a square holding a triangle (triples) beside the thermometer and in the strip. Color and pattern follow the digit. Nothing explains them on the page.
- Moon indicators: Earth's Moon (plain, computed), Phobos (square frame) and Deimos (triangle frame). Phobos and Deimos phases come from JPL Horizons vectors, seen from Mars at 12:00 UTC against the Sun direction. Unknown phases are dotted ghosts.
- NOAA's observed Kp file covers about a week, so backfilled days beyond that have no geomagnetic value.

## Maintenance

- Scheduled workflows in public repos are disabled after 60 days without repo activity. The job commits twice daily, but check the Actions tab if updates stop.
- Add a source: add a function and an id in `scripts/update.mjs`, add the same id with a weight, color and pattern in `index.html` (`SOURCES`, `REALM`, `PAT`).
- Data credits: Wikimedia Foundation (pageview statistics, CC BY-SA), Cboe Global Markets (VIX), NOAA Space Weather Prediction Center, NASA JPL Horizons. Check each provider's terms before commercial use.
