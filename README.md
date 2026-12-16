# Jung-o-Meter

Static site. No database. A GitHub Action reads four public sources twice a day and commits `history.json`. The page loads that file and calibrates itself against every recorded day.

## Deploy

1. Create a public GitHub repo and upload this folder's contents (keep `.github/`).
2. Settings > Actions > General > Workflow permissions: **Read and write**.
3. Settings > Pages > Deploy from branch: `main`, folder `/ (root)`.
4. Actions > **Update history** > Run workflow, backfill `365`. First run fills history from Wikipedia, VIX and the lunar cycle.
5. After the first scheduled run, confirm the live site's `history.json` shows a new `updated` time. If Pages does not redeploy after the bot commit, trigger a Pages build or use a personal access token for the push.

## Sources (all free, no keys)

| id | Reads | Forecast |
|---|---|---|
| trends | English Wikipedia daily human views: Synchronicity, Coincidence, Déjà vu, Carl Jung, vs trailing 90-day peak | none, one-day lag |
| markets | Cboe VIX close, 10 maps to 0, 40 to 100 | none, trading days only |
| geomagnetic | NOAA SWPC planetary Kp, daily mean | NOAA 3-day forecast |
| lunar | Closeness to new or full moon, computed | every day |

Google Trends is not used: no stable free official feed. Wikipedia attention is the substitute.

## Behaviour

- All days are UTC.
- A source that cannot be read leaves `null`. Nothing is estimated or filled in.
- Observed days older than 3 days are frozen. Recent days are refreshed each run.
- Jungs = 1.5 × weighted source score, weights renormalised over sources present.
- Days with fewer than 3 of 4 sources show "Partial data" and are excluded from calibration.
- Bands are percentiles of all recorded days (25, 75, 95), shown after 14 days. A plateau reads mid-range, a new extreme becomes the top.
- NOAA's observed Kp file covers about a week, so backfilled days beyond that have no geomagnetic value.

## Maintenance

- Scheduled workflows in public repos are disabled after 60 days without repo activity. The job commits twice daily, but check the Actions tab if updates stop.
- Add a source: add a function and an id in `scripts/update.mjs`, add the same id with a weight, color and pattern in `index.html` (`SOURCES`, `REALM`, `PAT`).
- Data credits: Wikimedia Foundation (pageview statistics, CC BY-SA), Cboe Global Markets (VIX), NOAA Space Weather Prediction Center. Check each provider's terms before commercial use.
