# Toothcraft

A Grafana data source that reads tutorial statistics from the Toothcraft stats API
(`https://toothcraftx.vercel.app/api/stats`).

Developed by Said Rustamov.

## What it can show

- **Events over time**: a time series of tutorials opened, steps opened, steps finished,
  tutorials left and total events. The bucket size (hour, day or week) follows the
  dashboard's time range.
- **Step funnel**: a table with how many students started, finished or quit each step.
- **Per-tooth summary**: a table with students, tutorials opened and steps finished per tooth.

Each query can be limited to one tooth, and can include, exclude or only use demo data.

## Configuration

Set **API URL** to the address of the stats endpoint. The default is
`https://toothcraftx.vercel.app/api/stats`. Click **Save & test** to check the connection.
