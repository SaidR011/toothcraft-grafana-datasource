/**
 * Plain functions that check the Toothcraft API's JSON and turn it into
 * Grafana data frames. They don't call Grafana or the network, so they are
 * easy to unit test (see convert.test.ts).
 */
import { createDataFrame, DataFrame, FieldType } from '@grafana/data';
import { DemoMode, EventsRow, StatsResponse, StepRow, ToothRow, ToothcraftQuery } from './types';

/** An error whose message is safe and helpful to show in a Grafana panel. */
export class ToothcraftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToothcraftError';
  }
}

/* ---------------------------------------------------------------------------
 * Building the request
 * ------------------------------------------------------------------------- */

export type Interval = 'hour' | 'day' | 'week';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Picks the bucket size from the dashboard's time range, so a short range
 * gets hourly points and a long one gets weekly points. (The API may still
 * pick a bigger bucket when there would be too many points.)
 */
export function pickInterval(fromMs: number, toMs: number): Interval {
  const span = toMs - fromMs;
  if (span <= 2 * DAY_MS) {
    return 'hour';
  }
  if (span <= 180 * DAY_MS) {
    return 'day';
  }
  return 'week';
}

/** Builds the query string the API expects: from, to, interval, demo and tooth. */
export function buildSearchParams(
  query: Pick<ToothcraftQuery, 'tooth' | 'demo'>,
  fromMs: number,
  toMs: number
): URLSearchParams {
  const params = new URLSearchParams({
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs).toISOString(),
    interval: pickInterval(fromMs, toMs),
    demo: query.demo ?? 'include',
  });
  if (query.tooth) {
    params.set('tooth', query.tooth);
  }
  return params;
}

export function isValidDemo(value: unknown): value is DemoMode {
  return value === 'include' || value === 'exclude' || value === 'only';
}

/** True when the text looks like an http(s) address. */
export function isValidApiUrl(url: string | undefined): boolean {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/* ---------------------------------------------------------------------------
 * Checking the response
 * ------------------------------------------------------------------------- */

const BAD_DATA = 'The Toothcraft API returned data in an unexpected format';

function num(row: Record<string, unknown>, key: string, where: string): number {
  const value = row[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ToothcraftError(`${BAD_DATA}: "${key}" in ${where} should be a number.`);
  }
  return value;
}

function str(row: Record<string, unknown>, key: string, where: string): string {
  const value = row[key];
  if (typeof value !== 'string') {
    throw new ToothcraftError(`${BAD_DATA}: "${key}" in ${where} should be text.`);
  }
  return value;
}

function list(data: Record<string, unknown>, key: string): Array<Record<string, unknown>> {
  const value = data[key];
  if (!Array.isArray(value)) {
    throw new ToothcraftError(`${BAD_DATA}: the "${key}" list is missing.`);
  }
  value.forEach((item, i) => {
    if (item === null || typeof item !== 'object') {
      throw new ToothcraftError(`${BAD_DATA}: item ${i + 1} of "${key}" is not an object.`);
    }
  });
  return value as Array<Record<string, unknown>>;
}

/**
 * Checks that the API's answer has the shape we expect and returns it typed.
 * Throws a ToothcraftError with a readable message when it doesn't.
 */
export function parseStats(data: unknown): StatsResponse {
  let body = data;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      throw new ToothcraftError('The Toothcraft API did not return JSON. Check that the API URL points to /api/stats.');
    }
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ToothcraftError(`${BAD_DATA}: expected a JSON object.`);
  }
  const obj = body as Record<string, unknown>;
  if (typeof obj.error === 'string') {
    throw new ToothcraftError(`The Toothcraft API reported an error: ${obj.error}`);
  }

  const events_over_time: EventsRow[] = list(obj, 'events_over_time').map((row, i) => {
    const where = `events_over_time item ${i + 1}`;
    const time = str(row, 'time', where);
    if (Number.isNaN(Date.parse(time))) {
      throw new ToothcraftError(`${BAD_DATA}: "time" in ${where} is not a date.`);
    }
    return {
      time,
      tutorial_open: num(row, 'tutorial_open', where),
      step_open: num(row, 'step_open', where),
      step_finish: num(row, 'step_finish', where),
      leave: num(row, 'leave', where),
      total: num(row, 'total', where),
    };
  });

  const steps: StepRow[] = list(obj, 'steps').map((row, i) => {
    const where = `steps item ${i + 1}`;
    return {
      tooth: str(row, 'tooth', where),
      step: num(row, 'step', where),
      step_id: str(row, 'step_id', where),
      started: num(row, 'started', where),
      finished: num(row, 'finished', where),
      quit: num(row, 'quit', where),
      left: num(row, 'left', where),
      finish_rate: num(row, 'finish_rate', where),
      quit_rate: num(row, 'quit_rate', where),
      // Average time can be missing when nobody finished the step.
      avg_minutes: row.avg_minutes === null || row.avg_minutes === undefined ? null : num(row, 'avg_minutes', where),
    };
  });

  const teeth: ToothRow[] = list(obj, 'teeth').map((row, i) => {
    const where = `teeth item ${i + 1}`;
    return {
      tooth: str(row, 'tooth', where),
      students: num(row, 'students', where),
      tutorials_opened: num(row, 'tutorials_opened', where),
      steps_finished: num(row, 'steps_finished', where),
    };
  });

  return {
    range: obj.range as StatsResponse['range'],
    totals: obj.totals as StatsResponse['totals'],
    events_over_time,
    steps,
    teeth,
  };
}

/* ---------------------------------------------------------------------------
 * Turning the response into Grafana data frames
 * ------------------------------------------------------------------------- */

/** "maxillary-central-incisor" -> "Maxillary central incisor" */
export function toothLabel(id: string): string {
  const words = id.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Events over time: one time column and one number column per event type. */
export function eventsFrame(stats: StatsResponse, refId?: string): DataFrame {
  const rows = stats.events_over_time;
  return createDataFrame({
    refId,
    name: 'Events over time',
    meta: { preferredVisualisationType: 'graph' },
    fields: [
      { name: 'Time', type: FieldType.time, values: rows.map((r) => Date.parse(r.time)) },
      { name: 'Tutorials opened', type: FieldType.number, values: rows.map((r) => r.tutorial_open) },
      { name: 'Steps opened', type: FieldType.number, values: rows.map((r) => r.step_open) },
      { name: 'Steps finished', type: FieldType.number, values: rows.map((r) => r.step_finish) },
      { name: 'Tutorials left', type: FieldType.number, values: rows.map((r) => r.leave) },
      { name: 'Total events', type: FieldType.number, values: rows.map((r) => r.total) },
    ],
  });
}

/** Step funnel: one table row per tooth and step. */
export function funnelFrame(stats: StatsResponse, refId?: string): DataFrame {
  const rows = stats.steps;
  return createDataFrame({
    refId,
    name: 'Step funnel',
    meta: { preferredVisualisationType: 'table' },
    fields: [
      { name: 'Tooth', type: FieldType.string, values: rows.map((r) => toothLabel(r.tooth)) },
      { name: 'Step', type: FieldType.number, values: rows.map((r) => r.step) },
      { name: 'Step name', type: FieldType.string, values: rows.map((r) => `${r.step}. ${r.step_id}`) },
      { name: 'Started', type: FieldType.number, values: rows.map((r) => r.started) },
      { name: 'Finished', type: FieldType.number, values: rows.map((r) => r.finished) },
      { name: 'Quit', type: FieldType.number, values: rows.map((r) => r.quit) },
      { name: 'Left', type: FieldType.number, values: rows.map((r) => r.left) },
      {
        name: 'Finish rate',
        type: FieldType.number,
        values: rows.map((r) => r.finish_rate),
        config: { unit: 'percentunit', decimals: 1 },
      },
      {
        name: 'Quit rate',
        type: FieldType.number,
        values: rows.map((r) => r.quit_rate),
        config: { unit: 'percentunit', decimals: 1 },
      },
      {
        name: 'Avg minutes',
        type: FieldType.number,
        values: rows.map((r) => r.avg_minutes),
        config: { decimals: 1 },
      },
    ],
  });
}

/** Per-tooth summary: one table row per tooth. */
export function teethFrame(stats: StatsResponse, refId?: string): DataFrame {
  const rows = stats.teeth;
  return createDataFrame({
    refId,
    name: 'Tooth summary',
    meta: { preferredVisualisationType: 'table' },
    fields: [
      { name: 'Tooth', type: FieldType.string, values: rows.map((r) => toothLabel(r.tooth)) },
      { name: 'Students', type: FieldType.number, values: rows.map((r) => r.students) },
      { name: 'Tutorials opened', type: FieldType.number, values: rows.map((r) => r.tutorials_opened) },
      { name: 'Steps finished', type: FieldType.number, values: rows.map((r) => r.steps_finished) },
    ],
  });
}

export function toFrame(stats: StatsResponse, query: Pick<ToothcraftQuery, 'queryType' | 'refId'>): DataFrame {
  switch (query.queryType) {
    case 'funnel':
      return funnelFrame(stats, query.refId);
    case 'teeth':
      return teethFrame(stats, query.refId);
    case 'events':
    default:
      return eventsFrame(stats, query.refId);
  }
}

/* ---------------------------------------------------------------------------
 * Error messages
 * ------------------------------------------------------------------------- */

interface FetchErrorLike {
  status?: number;
  statusText?: string;
  data?: unknown;
}

function apiErrorText(data: unknown): string | undefined {
  if (typeof data === 'string') {
    return data.trim() || undefined;
  }
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>;
    if (typeof d.error === 'string') {
      return d.error;
    }
    if (typeof d.message === 'string') {
      return d.message;
    }
  }
  return undefined;
}

/**
 * Turns anything thrown while calling the API into one clear sentence for
 * the user. `apiUrl` is the address from the configuration page.
 */
const TOKEN_MESSAGE =
  'The Toothcraft API needs the stats token, or the token is wrong. Put it in "Stats token" on this data source\'s configuration page (it is STATS_TOKEN in the website\'s Vercel settings).';

export function describeError(err: unknown, apiUrl: string): string {
  if (err instanceof ToothcraftError) {
    return err.message;
  }
  const e = (err ?? {}) as FetchErrorLike;
  const status = typeof e.status === 'number' ? e.status : undefined;
  const detail = apiErrorText(e.data);

  // A 401 from the API means the token is missing or wrong. Grafana's data proxy hands it on as
  // 400 "Authentication to data source failed" (so that Grafana itself does not sign the user out).
  if (
    status === 401 ||
    (status === 400 && /authentication to data source failed/i.test(JSON.stringify(e.data ?? '')))
  ) {
    return TOKEN_MESSAGE;
  }
  if (status === 400) {
    return `The Toothcraft API rejected the request${detail ? `: ${detail}` : '.'}`;
  }
  if (status === 404) {
    return `Nothing was found at ${apiUrl} (404). Check the API URL in the data source settings.`;
  }
  if (status === 403) {
    return `The Toothcraft API refused access (${status}).`;
  }
  // Grafana's data proxy answers 502/503/504 when it can't reach the API, and
  // status 0 or no status means the request never got an answer.
  if (status === undefined || status === 0 || status === 502 || status === 503 || status === 504) {
    return `Could not reach the Toothcraft API at ${apiUrl}. Check the URL and that the server is online.`;
  }
  if (status >= 500) {
    return `The Toothcraft API had a server error (${status}). Try again later.`;
  }
  return `The Toothcraft API request failed (${status}${detail ? `: ${detail}` : e.statusText ? `: ${e.statusText}` : ''}).`;
}
