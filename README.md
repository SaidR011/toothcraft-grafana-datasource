# Toothcraft data source for Grafana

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

Requests go through Grafana's data proxy (the `stats` route in `src/plugin.json`), so the
browser never calls the API directly. The time range, interval, tooth and demo settings
are sent as the API's `from`, `to`, `interval`, `tooth` and `demo` parameters.

## Project layout

| File | What it does |
| --- | --- |
| `src/datasource.ts` | Sends queries to the API and runs "Save & test" |
| `src/convert.ts` | Checks the API's JSON, builds Grafana data frames, writes error messages |
| `src/components/ConfigEditor.tsx` | The configuration page |
| `src/components/QueryEditor.tsx` | The query editor |
| `src/*.test.ts(x)` | Unit tests (Jest) |
| `tests/*.spec.ts` | Browser tests (Playwright) |
| `provisioning/` | The data source and the "Toothcraft Analytics" dashboard that Grafana loads at start |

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

## Tests

```bash
npm run test:ci      # unit tests
npm run typecheck    # TypeScript check
npm run lint         # code style
```

Browser tests need Grafana running and the Playwright browser installed:

```bash
npm exec playwright install chromium
npm run e2e
```

## License

Apache 2.0
