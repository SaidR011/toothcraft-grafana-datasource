# Toothcraft data source for Grafana

> **Main project documentation:** the
> [Toothcraft Analytics README](https://github.com/SaidR011/toothcraft-grafana-plugin#readme)
> (what the project is, architecture diagram, install and run, screenshots, security and privacy,
> research, bonuses). This README covers the data source in detail.

A frontend-only Grafana data source plugin that reads tutorial statistics from the
Toothcraft stats API and turns them into Grafana data. Developed by Said Rustamov.

It was made with the official generator (`@grafana/create-plugin`) and goes together with
the [Toothcraft Analytics panel plugin](https://github.com/SaidR011/toothcraft-grafana-plugin).

## What it does

- **Configuration page**: the API URL (default `https://toothcraftx.vercel.app/api/stats`)
  and a working **Save & test** button.
- **Query editor** with three options:
  - **Show**: events over time, step funnel, or per-tooth summary
  - **Tooth**: one tooth or all teeth
  - **Demo data**: include, exclude or only demo data
- **Data conversion**: events over time become a time series; the step funnel and the
  per-tooth summary become tables.
- **Clear errors** when the API can't be reached, the address is wrong, or the answer
  isn't the expected JSON.
- **Live updates**: panels update by themselves a few seconds after a student opens or
  finishes a step, without clicking refresh (see [Live updates](#live-updates)).
- **Alerts**: Grafana warns when students quit a step too often or suddenly leave in large
  numbers (see [Alerts](#alerts)).

Requests go through Grafana's data proxy (the `stats` route in `src/plugin.json`), so the
browser never calls the API directly. The time range, interval, tooth and demo settings
are sent as the API's `from`, `to`, `interval`, `tooth` and `demo` parameters.

## Project layout

| File                              | What it does                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `src/datasource.ts`               | Sends queries to the API and runs "Save & test"                                      |
| `src/convert.ts`                  | Checks the API's JSON, builds Grafana data frames, writes error messages             |
| `src/components/ConfigEditor.tsx` | The configuration page                                                               |
| `src/components/QueryEditor.tsx`  | The query editor                                                                     |
| `live/`                           | The live bridge: passes new events from the database to Grafana Live                 |
| `live/alert-log.mjs`              | Receives Grafana's alert notifications and prints them                               |
| `src/*.test.ts(x)`                | Unit tests (Jest)                                                                    |
| `tests/*.spec.ts`                 | Browser tests (Playwright)                                                           |
| `provisioning/`                   | The data source and the "Toothcraft Analytics" dashboard that Grafana loads at start |
| `provisioning/alerting/`          | The alert rules and where their notifications go                                     |

## Run it

You need Node.js 24 and Docker.

```bash
npm install
npm run build
docker compose up -d
```

Then open http://localhost:3000 and go to **Dashboards → Toothcraft Analytics**.

The docker compose setup also loads the Toothcraft Analytics panel plugin from a folder
next to this one (`../saidrustamov-toothcraftanalytics-panel/dist`). Build that plugin
first, or set `PANEL_PLUGIN_DIR` to its `dist` folder. Without it, everything else still works.

Stop Grafana with `docker compose down`. After changing `src/plugin.json`, restart Grafana.

## The stats token

The Toothcraft stats API is not public: it only answers Grafana when Grafana sends a secret
token, and the signed-in admin on the website. The token is the same value in two places:

- on the website: the Vercel environment variable `STATS_TOKEN`;
- in Grafana: the data source's **Stats token** field. Grafana keeps it encrypted and adds it
  to each request on the server (`Authorization: Bearer …`, see the `stats` route in
  `src/plugin.json`), so it never reaches the browser.

With docker compose, put it in the git-ignored `.env` file next to `docker-compose.yaml`:

```bash
TOOTHCRAFT_STATS_TOKEN=<the token>
```

Grafana reads it at start-up (`provisioning/datasources/datasources.yml`). Never commit the
token. If it is missing or wrong, panels and **Save & test** say that the API needs the stats
token. Note: if the data source was changed in Grafana after start-up, Grafana keeps that
version; delete the data source and restart Grafana to load the file again.

## Live updates

```text
student on Toothcraft
  -> POST /api/track (Vercel) saves the event in Postgres and sends a notice (pg_notify)
  -> live bridge (live/bridge.mjs, runs in docker compose) hears it (LISTEN)
  -> Grafana Live (built into Grafana) gets it and sends it over a WebSocket to the browser
  -> the data source reads /api/stats again and every panel shows the new numbers
```

- The notice says only what happened (event, tooth, step), never who.
- Vercel functions can't keep a connection open, so the one connection that stays open is
  the bridge's, on your computer, next to Grafana.
- Many events at once cause at most one re-read every 1.5 seconds.
- Live updates work when the time range ends at "now" (for example "Last 30 days"). They can be
  turned off on the data source's configuration page (**Live updates** switch).

**Setup.** Put the Toothcraft database address in a file named `.env` next to
`docker-compose.yaml` (git ignores this file; never commit it):

```bash
DATABASE_URL=postgresql://...
```

It is the same `DATABASE_URL` that Vercel uses (Vercel → project → Settings → Environment
Variables, or the Neon console). Neon's "pooled" address (with `-pooler` in the host name) can't
listen, so the bridge switches it to the direct one by itself. Then:

```bash
docker compose up -d --build
docker compose logs live    # should say "Listening for new events"
```

Without `DATABASE_URL`, everything else works; the panel's badge says **Not live** and tells you why.

The bridge keeps one database connection open while it runs. Neon may stay awake during that
time, which uses its free compute hours, so stop Grafana with `docker compose down` when you
are not using it.

**Try it.** Send a made-up event (add `"step": 3, "step_id": "..."` for step events):

```bash
curl -X POST https://toothcraftx.vercel.app/api/track -H 'Content-Type: application/json' \
  -d "{\"event\":\"tutorial_open\",\"tooth\":\"maxillary-central-incisor\",\"anon\":\"$(uuidgen)\",\"session\":\"$(uuidgen)\"}"
```

Within a few seconds **Total events** and **Tutorials opened** go up by one. Note that this is
saved as a real event (not demo data).

## Alerts

Grafana checks two alert rules every 5 minutes and shows them on the dashboard, in the
**Alert rules** panel (each rule: _Firing_ or _Normal_) and the **Firing now** panel (which tooth and
step is alerting).

| Rule                          | Fires when                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Students quit a step**      | a step's quit rate over the last 30 days is above **25%** (only steps that at least 5 students started). One alert per tooth + step. |
| **Spike in students leaving** | the last hour had at least **5** "leave" events, and at least **3×** as many as a normal hour of the week before.                    |

Everything is in one file, `provisioning/alerting/toothcraft-alerts.yaml`, which Grafana loads at
start-up. To change a limit, edit the number marked `CHANGE ME` and run
`docker compose restart grafana`. (Rules from this file are shown as "Provisioned" in Grafana and
can't be changed in the UI; that keeps the file and Grafana the same.)

**Why a second data source?** Grafana checks alerts on its server, even when no one has the
dashboard open. The Toothcraft data source runs in the browser, so it can't do that. The alert rules
therefore read the same `/api/stats` through **Toothcraft (alerts)**, made with Grafana's official
[Infinity](https://grafana.com/grafana/plugins/yesoreyeram-infinity-datasource/) plugin. Docker
compose installs it by itself, and it uses the same stats token from `.env`. Each check makes 4
small requests to `/api/stats`, so while Grafana runs the database is used every 5 minutes.

**Where notifications go.** On this computer they go to the small `alert-log` service of docker
compose, which prints them. No e-mail account is needed:

```bash
docker compose logs -f alert-log
```

```text
2026-12-19 22:19:56 ALERT: Students quit a step - mandibular-second-premolar, step "occlusal": 33.3% of students quit (9 started it). The limit is 25%.
```

When the problem is gone, it prints `OK again: ...`. To try the path without waiting for a real
alert: **Alerting → Notification configuration → Toothcraft local log → View → Test → Send test
notification**. The log then shows `ALERT: TestAlert - Notification test`.

### Alerts by e-mail

1. Put your mail server's settings in the git-ignored `.env` file (never commit them), for
   example for Gmail with an [app password](https://support.google.com/accounts/answer/185833):

   ```bash
   GF_SMTP_ENABLED=true
   GF_SMTP_HOST=smtp.gmail.com:587
   GF_SMTP_USER=you@gmail.com
   GF_SMTP_PASSWORD=<the app password>
   GF_SMTP_FROM_ADDRESS=you@gmail.com
   ```

2. In `provisioning/alerting/toothcraft-alerts.yaml`, remove the `#` in front of the
   **Toothcraft email** contact point, put your address in `addresses`, and under `policies` change
   `receiver: Toothcraft local log` to `receiver: Toothcraft email`.
3. Run `docker compose up -d`, then send a test e-mail: **Alerting → Notification configuration →
   Toothcraft email → View → Test**.

## Tests

```bash
npm run test:ci      # unit tests
npm run typecheck    # TypeScript check
npm run lint         # code style
```

The live bridge and the alert log have their own tests: `cd live && npm install && npm test`.

Browser tests need Grafana running and the Playwright browser installed:

```bash
npm exec playwright install chromium
npm run e2e
```

## License

Apache 2.0
