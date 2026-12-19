import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, formatAlerts } from './alert-log.mjs';

const firing = {
  status: 'firing',
  alerts: [
    {
      status: 'firing',
      labels: { alertname: 'Students quit a step', tooth: 'mandibular-second-premolar', step: 'occlusal' },
      annotations: { summary: 'mandibular-second-premolar, step "occlusal": 33.3% of students\n quit.' },
    },
    { status: 'resolved', labels: { alertname: 'Spike in students leaving' }, annotations: {} },
  ],
};

test('formatAlerts: one line per alert, firing and resolved', () => {
  assert.deepEqual(formatAlerts(firing), [
    'ALERT: Students quit a step - mandibular-second-premolar, step "occlusal": 33.3% of students quit.',
    'OK again: Spike in students leaving',
  ]);
});

test('formatAlerts: odd messages do not crash', () => {
  assert.equal(formatAlerts({}).length, 1);
  assert.equal(formatAlerts(null).length, 1);
  assert.deepEqual(formatAlerts({ alerts: [{}] }), ['OK again: Alert']);
});

test('server: accepts Grafana webhooks on POST /alerts only', async () => {
  const server = createServer();
  await new Promise((r) => server.listen(0, r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const logged = [];
  const orig = console.log;
  console.log = (...a) => logged.push(a.join(' '));
  try {
    const ok = await fetch(`${url}/alerts`, { method: 'POST', body: JSON.stringify(firing) });
    assert.equal(ok.status, 200);
    assert.equal(logged.length, 2);
    assert.match(logged[0], /ALERT: Students quit a step/);

    const bad = await fetch(`${url}/alerts`, { method: 'POST', body: 'not json' });
    assert.equal(bad.status, 400);
    const other = await fetch(`${url}/other`, { method: 'POST', body: '{}' });
    assert.equal(other.status, 404);
  } finally {
    console.log = orig;
    server.close();
  }
});
