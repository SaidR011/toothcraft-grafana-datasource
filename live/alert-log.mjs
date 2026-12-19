/**
 * Toothcraft alert log: a tiny web server that receives Grafana's alert notifications and prints
 * them, so alerts work on this computer without an e-mail account.
 *
 *   Grafana alert rule fires --webhook (POST /alerts)--> this program --> `docker compose logs alert-log`
 *
 * Grafana sends the notifications here because of the "Toothcraft local log" contact point in
 * provisioning/alerting/toothcraft-alerts.yaml. To get e-mails instead, see README, "Alerts by e-mail".
 *
 * Settings (environment variables):
 *   PORT   default 8080
 */
import http from 'node:http';

const MAX_BODY = 1_000_000;

/**
 * One readable line per alert in Grafana's webhook message. The message looks like
 * { status, alerts: [{ status, labels, annotations, startsAt, endsAt, dashboardURL, ... }] }.
 */
export function formatAlerts(body) {
  const alerts = Array.isArray(body?.alerts) ? body.alerts : [];
  if (!alerts.length) {
    return [`(a notification without alerts, status: ${body?.status ?? 'unknown'})`];
  }
  return alerts.map((a) => {
    const firing = a?.status === 'firing';
    const name = a?.labels?.alertname ?? 'Alert';
    const text = a?.annotations?.summary ?? a?.annotations?.description ?? '';
    const head = firing ? `ALERT: ${name}` : `OK again: ${name}`;
    return [head, text && `- ${text.replace(/\s+/g, ' ').trim()}`].filter(Boolean).join(' ');
  });
}

const log = (...a) => console.log(new Date().toISOString().slice(0, 19).replace('T', ' '), ...a);

export function createServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/alerts') {
      res.writeHead(req.method === 'GET' && req.url === '/' ? 200 : 404, { 'Content-Type': 'text/plain' });
      res.end(req.url === '/' ? 'Toothcraft alert log: Grafana sends alerts to POST /alerts\n' : 'Not found\n');
      return;
    }
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        res.writeHead(413).end();
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (res.writableEnded) {
        return;
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain' }).end('Expected JSON\n');
        return;
      }
      for (const line of formatAlerts(body)) {
        log(line);
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok\n');
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT) || 8080;
  createServer().listen(port, () => log(`Waiting for Grafana alerts on port ${port} (POST /alerts)`));
}
