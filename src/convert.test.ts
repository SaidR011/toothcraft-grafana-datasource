import { FieldType } from '@grafana/data';
import {
  buildSearchParams,
  describeError,
  eventsFrame,
  funnelFrame,
  isValidApiUrl,
  parseStats,
  pickInterval,
  teethFrame,
  toothLabel,
  ToothcraftError,
} from './convert';
import { SAMPLE_STATS } from './testdata';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const API = 'https://toothcraftx.vercel.app/api/stats';

describe('pickInterval', () => {
  it('uses hours for short ranges, days for medium and weeks for long ones', () => {
    expect(pickInterval(0, 6 * HOUR)).toBe('hour');
    expect(pickInterval(0, 30 * DAY)).toBe('day');
    expect(pickInterval(0, 365 * DAY)).toBe('week');
  });
});

describe('buildSearchParams', () => {
  it('sends the time range, interval, demo setting and tooth', () => {
    const from = Date.UTC(2026, 11, 1);
    const to = Date.UTC(2026, 11, 8);
    const params = buildSearchParams({ tooth: 'maxillary-central-incisor', demo: 'exclude' }, from, to);
    expect(params.get('from')).toBe('2026-12-01T00:00:00.000Z');
    expect(params.get('to')).toBe('2026-12-08T00:00:00.000Z');
    expect(params.get('interval')).toBe('day');
    expect(params.get('demo')).toBe('exclude');
    expect(params.get('tooth')).toBe('maxillary-central-incisor');
  });

  it('leaves out the tooth for "all teeth" and includes demo data by default', () => {
    const params = buildSearchParams({ tooth: '' }, 0, DAY);
    expect(params.has('tooth')).toBe(false);
    expect(params.get('demo')).toBe('include');
  });
});

describe('isValidApiUrl', () => {
  it('accepts http and https addresses only', () => {
    expect(isValidApiUrl(API)).toBe(true);
    expect(isValidApiUrl('toothcraftx.vercel.app')).toBe(false);
    expect(isValidApiUrl('ftp://example.com')).toBe(false);
    expect(isValidApiUrl('')).toBe(false);
  });
});

describe('parseStats', () => {
  it('accepts a correct answer', () => {
    const stats = parseStats(SAMPLE_STATS);
    expect(stats.events_over_time).toHaveLength(2);
    expect(stats.steps[1].avg_minutes).toBeNull();
    expect(stats.teeth[0].tooth).toBe('maxillary-central-incisor');
  });

  it('accepts the answer as JSON text', () => {
    expect(parseStats(JSON.stringify(SAMPLE_STATS)).teeth).toHaveLength(2);
  });

  it('explains when the answer is a web page instead of JSON', () => {
    expect(() => parseStats('<!DOCTYPE html><html></html>')).toThrow(/did not return JSON/);
  });

  it('explains when a list is missing', () => {
    const { steps, ...rest } = SAMPLE_STATS;
    expect(() => parseStats(rest)).toThrow('the "steps" list is missing');
  });

  it('explains when a number has the wrong type', () => {
    const broken = {
      ...SAMPLE_STATS,
      teeth: [{ tooth: 'x', students: 'many', tutorials_opened: 1, steps_finished: 1 }],
    };
    expect(() => parseStats(broken)).toThrow('"students" in teeth item 1 should be a number');
  });

  it("passes on the API's own error message", () => {
    expect(() => parseStats({ error: 'demo must be include, exclude or only' })).toThrow(
      'The Toothcraft API reported an error: demo must be include, exclude or only'
    );
  });
});

describe('data frames', () => {
  const stats = parseStats(SAMPLE_STATS);

  it('turns events over time into a time series', () => {
    const frame = eventsFrame(stats, 'A');
    expect(frame.refId).toBe('A');
    expect(frame.length).toBe(2);
    expect(frame.fields[0].type).toBe(FieldType.time);
    expect(frame.fields[0].values[0]).toBe(Date.parse('2026-12-17T00:00:00.000Z'));
    expect(frame.fields.map((f) => f.name)).toEqual([
      'Time',
      'Tutorials opened',
      'Steps opened',
      'Steps finished',
      'Tutorials left',
      'Total events',
    ]);
    expect(frame.fields[5].values).toEqual([45, 95]);
  });

  it('turns the steps into a funnel table', () => {
    const frame = funnelFrame(stats);
    expect(frame.meta?.preferredVisualisationType).toBe('table');
    const byName = Object.fromEntries(frame.fields.map((f) => [f.name, f]));
    expect(byName['Tooth'].values).toEqual(['Maxillary central incisor', 'Maxillary central incisor']);
    expect(byName['Step name'].values).toEqual(['1. prepare', '2. draw']);
    expect(byName['Finish rate'].config.unit).toBe('percentunit');
    expect(byName['Avg minutes'].values).toEqual([3.5, null]);
  });

  it('turns the teeth into a summary table', () => {
    const frame = teethFrame(stats);
    expect(frame.length).toBe(2);
    expect(frame.fields.map((f) => f.name)).toEqual(['Tooth', 'Students', 'Tutorials opened', 'Steps finished']);
  });
});

describe('toothLabel', () => {
  it('makes tooth ids readable', () => {
    expect(toothLabel('mandibular-second-premolar')).toBe('Mandibular second premolar');
  });
});

describe('describeError', () => {
  it('says where the stats token goes when the API answers 401', () => {
    expect(describeError({ status: 401, data: { error: 'Sign in' } }, API)).toMatch(
      /needs the stats token.*"Stats token"/
    );
  });

  it("recognises the 401 when Grafana's data proxy passes it on as 400", () => {
    expect(describeError({ status: 400, data: 'Authentication to data source failed' }, API)).toMatch(
      /needs the stats token/
    );
    // what Grafana's request helper makes of the proxy's plain-text answer
    expect(
      describeError(
        { status: 400, data: { error: 'Bad Request', message: 'Authentication to data source failed' } },
        API
      )
    ).toMatch(/needs the stats token/);
    expect(describeError({ status: 400, data: { error: 'bad tooth' } }, API)).toBe(
      'The Toothcraft API rejected the request: bad tooth'
    );
  });

  it('keeps our own messages', () => {
    expect(describeError(new ToothcraftError('Bad data.'), API)).toBe('Bad data.');
  });

  it('explains when the API cannot be reached', () => {
    expect(describeError({ status: 502, data: { message: 'Bad Gateway' } }, API)).toBe(
      `Could not reach the Toothcraft API at ${API}. Check the URL and that the server is online.`
    );
    expect(describeError(new TypeError('Failed to fetch'), API)).toMatch(/Could not reach/);
  });

  it('explains a wrong address and a rejected request', () => {
    expect(describeError({ status: 404, data: 'Not found' }, API)).toMatch(/Check the API URL/);
    expect(describeError({ status: 400, data: { error: 'from and to must be dates' } }, API)).toBe(
      'The Toothcraft API rejected the request: from and to must be dates'
    );
  });
});
