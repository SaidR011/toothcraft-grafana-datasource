// Tests for the live bridge:   node --test live/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directUrl, push, statusLine, toLines } from './bridge.mjs';

const T = 1_700_000_000_000_000_000n;

test('one line per event, with tags and the step', () => {
  const payload = JSON.stringify({
    n: 2,
    events: [
      { event: 'step_open', tooth: 'maxillary-central-incisor', step: 5, step_id: 'narrow-palatal' },
      { event: 'leave', tooth: 'a b,c', step: null },
    ],
  });
  assert.deepEqual(toLines(payload, T), [
    `events,event=step_open,tooth=maxillary-central-incisor count=1i,step=5i ${T}`,
    `events,event=leave,tooth=a\\ b\\,c count=1i,step=0i ${T + 1n}`,
  ]);
});

test('a bad payload still counts as one event', () => {
  assert.deepEqual(toLines('not json', T), [`events,event=unknown,tooth=unknown count=1i ${T}`]);
});

test('heartbeat says whether the database is connected', () => {
  assert.equal(statusLine(true, T), `status db=1i ${T}`);
  assert.equal(statusLine(false, T), `status db=0i ${T}`);
});

test("Neon's pooled address becomes the direct one (LISTEN needs it)", () => {
  assert.equal(
    directUrl('postgresql://u:p@ep-cool-123-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require'),
    'postgresql://u:p@ep-cool-123.eu-central-1.aws.neon.tech/neondb?sslmode=require'
  );
  assert.equal(directUrl('postgres://postgres@localhost:5432/postgres'), 'postgres://postgres@localhost:5432/postgres');
});

test('push sends the lines to Grafana Live, with the token when there is one', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push([url, init]);
    return { ok: true, text: async () => '' };
  };
  await push(['a', 'b'], { grafanaUrl: 'http://grafana:3000/', token: 'tok', fetchImpl });
  assert.equal(calls[0][0], 'http://grafana:3000/api/live/push/toothcraft');
  assert.equal(calls[0][1].body, 'a\nb');
  assert.equal(calls[0][1].headers.Authorization, 'Bearer tok');
  await push(['a'], { grafanaUrl: 'http://grafana:3000', fetchImpl });
  assert.equal(calls[1][1].headers.Authorization, undefined);
});

test('push reports when Grafana refuses', async () => {
  const fetchImpl = async () => ({ ok: false, status: 401, text: async () => 'Unauthorized' });
  await assert.rejects(push(['a'], { grafanaUrl: 'http://g', fetchImpl }), /401/);
});
