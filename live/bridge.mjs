/**
 * Toothcraft live bridge: passes new usage events from the Toothcraft database to Grafana Live.
 *
 *   Toothcraft website --pg_notify--> Postgres --LISTEN--> this bridge --HTTP push--> Grafana Live
 *   --WebSocket--> the dashboards in your browser, which then read /api/stats again.
 *
 * The website (api/track.ts) sends a Postgres notification on the channel "toothcraft_events"
 * each time it saves events. This program keeps one connection open, listens on that channel,
 * and pushes each notification to Grafana's built-in Live server. Every 10 seconds it also
 * pushes a heartbeat, so the panel can show whether live updates are working.
 *
 * Settings (environment variables):
 *   DATABASE_URL   the Toothcraft Postgres address (the same one Vercel uses). Without it the
 *                  bridge still runs and reports "no database" in its heartbeat.
 *   GRAFANA_URL    default http://grafana:3000 (the Grafana container of docker compose)
 *   GRAFANA_TOKEN  a Grafana service account token (Admin). Not needed for the local setup,
 *                  which lets anonymous visitors in as Admin.
 */
import pg from 'pg';

export const CHANNEL = 'toothcraft_events';
/** Grafana Live stream id: messages arrive on stream/toothcraft/events and stream/toothcraft/status */
export const STREAM = 'toothcraft';
const HEARTBEAT_MS = 10_000;

/**
 * Neon's "pooled" address (host with "-pooler") cannot LISTEN. The direct address is the same
 * host without "-pooler", so either can be pasted.
 */
export function directUrl(url) {
  try {
    const u = new URL(url);
    u.hostname = u.hostname.replace('-pooler.', '.');
    return u.toString();
  } catch {
    return url;
  }
}

/** Influx line protocol needs commas, spaces and "=" in tag values escaped. */
const tag = (v) => String(v).replace(/[,= ]/g, '\\$&');
const int = (v) => (Number.isInteger(v) ? `${v}i` : '0i');

/**
 * The notification's JSON payload -> lines for Grafana Live's push API (one per event).
 * Payload: { events: [{ event, tooth, step, step_id }], n } (n = how many were saved)
 */
export function toLines(payload, nowNs = BigInt(Date.now()) * 1_000_000n) {
  let data;
  try {
    data = JSON.parse(payload);
  } catch {
    data = null;
  }
  const events = Array.isArray(data?.events) ? data.events.slice(0, 50) : [];
  if (!events.length) {
    return [`events,event=unknown,tooth=unknown count=1i ${nowNs}`];
  }
  return events.map(
    (e, i) =>
      `events,event=${tag(e.event ?? 'unknown')},tooth=${tag(e.tooth ?? 'unknown')} count=1i,step=${int(e.step)} ${nowNs + BigInt(i)}`
  );
}

export function statusLine(dbOk, nowNs = BigInt(Date.now()) * 1_000_000n) {
  return `status db=${dbOk ? 1 : 0}i ${nowNs}`;
}

/** Sends lines to Grafana Live (POST /api/live/push/<stream>). */
export async function push(lines, { grafanaUrl, token, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(`${grafanaUrl.replace(/\/+$/, '')}/api/live/push/${STREAM}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: lines.join('\n'),
  });
  if (!res.ok) {
    throw new Error(`Grafana answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
/** never print the database password */
const safe = (url) => url.replace(/\/\/([^:@/]+):[^@/]*@/, '//$1:***@');

async function main() {
  const grafanaUrl = process.env.GRAFANA_URL || 'http://grafana:3000';
  const token = process.env.GRAFANA_TOKEN || '';
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  const opts = { grafanaUrl, token };
  let dbOk = false;
  let grafanaOk = true;

  const send = async (lines) => {
    try {
      await push(lines, opts);
      if (!grafanaOk) {
        log('Grafana reached again.');
      }
      grafanaOk = true;
    } catch (err) {
      if (grafanaOk) {
        log(`Could not push to Grafana at ${grafanaUrl}: ${err.message}`);
      }
      grafanaOk = false;
    }
  };

  setInterval(() => void send([statusLine(dbOk)]), HEARTBEAT_MS);
  void send([statusLine(dbOk)]);

  if (!dbUrl) {
    log(
      'No DATABASE_URL: live updates are off. Put the Toothcraft database address in the .env file next to docker-compose.yaml and restart.'
    );
    return;
  }

  const url = directUrl(dbUrl);
  let delay = 2000;
  for (;;) {
    const local = /@(localhost|127\.0\.0\.1|host\.docker\.internal|postgres)[:/]/.test(url);
    const client = new pg.Client({
      connectionString: url,
      ssl: local ? false : { rejectUnauthorized: true },
      keepAlive: true,
    });
    try {
      await client.connect();
      client.on('notification', (n) => {
        if (n.channel !== CHANNEL) {
          return;
        }
        const lines = toLines(n.payload ?? '');
        log(`event${lines.length > 1 ? 's' : ''}: ${lines.length}`);
        void send(lines);
      });
      await client.query(`LISTEN ${CHANNEL}`);
      dbOk = true;
      delay = 2000;
      log(`Listening for new events at ${safe(url)}`);
      void send([statusLine(true)]);
      // stay here until the connection drops
      await new Promise((resolve) => {
        client.on('error', (err) => {
          log(`Database connection error: ${err.message}`);
          resolve();
        });
        client.on('end', resolve);
      });
    } catch (err) {
      log(`Could not listen on the database: ${err.message}`);
    }
    dbOk = false;
    void send([statusLine(false)]);
    await client.end().catch(() => {});
    log(`Trying again in ${delay / 1000} s`);
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 2, 60_000);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
