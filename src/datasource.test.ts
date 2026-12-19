import {
  DataQueryRequest,
  DataSourceInstanceSettings,
  dateTime,
  LiveChannelEvent,
  LiveChannelEventType,
  LoadingState,
} from '@grafana/data';
import { lastValueFrom, of, Subject, throwError } from 'rxjs';
import { DataSource } from './datasource';
import { SAMPLE_STATS } from './testdata';
import { ToothcraftOptions, ToothcraftQuery } from './types';

// Pretend to be Grafana: record every request and answer it ourselves.
const fetchMock = jest.fn();
// Grafana Live, faked: the tests push "messages" into this subject.
let live = new Subject<LiveChannelEvent<unknown>>();
const getStreamMock = jest.fn(() => live.asObservable());
jest.mock('@grafana/runtime', () => ({
  ...jest.requireActual('@grafana/runtime'),
  getBackendSrv: () => ({ fetch: fetchMock }),
  getTemplateSrv: () => ({ replace: (value: string) => value }),
  getGrafanaLiveSrv: () => ({ getStream: getStreamMock }),
}));

const API = 'https://toothcraftx.vercel.app/api/stats';

function makeDataSource(apiUrl: string | undefined = API, liveUpdates?: boolean) {
  const settings = {
    id: 1,
    uid: 'toothcraft',
    name: 'Toothcraft',
    type: 'saidrustamov-toothcraft-datasource',
    url: '/api/datasources/proxy/uid/toothcraft',
    jsonData: { apiUrl, liveUpdates },
    meta: {},
  } as unknown as DataSourceInstanceSettings<ToothcraftOptions>;
  return new DataSource(settings);
}

function makeRequest(targets: ToothcraftQuery[]) {
  const from = dateTime('2026-12-01T00:00:00Z');
  const to = dateTime('2026-12-08T00:00:00Z');
  return {
    targets,
    range: { from, to, raw: { from, to } },
    scopedVars: {},
  } as unknown as DataQueryRequest<ToothcraftQuery>;
}

beforeEach(() => fetchMock.mockReset());

describe('DataSource.query', () => {
  it('asks the API through the Grafana proxy and returns a table', async () => {
    fetchMock.mockReturnValue(of({ status: 200, data: SAMPLE_STATS }));
    const ds = makeDataSource();

    const result = await lastValueFrom(
      ds.query(makeRequest([{ refId: 'A', queryType: 'teeth', tooth: 'maxillary-central-incisor', demo: 'only' }]))
    );

    const url: string = fetchMock.mock.calls[0][0].url;
    expect(url.startsWith('/api/datasources/proxy/uid/toothcraft/stats?')).toBe(true);
    expect(url).toContain('tooth=maxillary-central-incisor');
    expect(url).toContain('demo=only');
    expect(url).toContain('interval=day');
    expect(result.errors).toBeUndefined();
    expect(result.data[0].refId).toBe('A');
    expect(result.data[0].fields[0].name).toBe('Tooth');
  });

  it('shows a clear message when the API is unreachable', async () => {
    fetchMock.mockReturnValue(throwError(() => ({ status: 502, data: { message: 'Bad Gateway' } })));
    const result = await lastValueFrom(makeDataSource().query(makeRequest([{ refId: 'A', queryType: 'events' }])));

    expect(result.data).toHaveLength(0);
    expect(result.errors?.[0].refId).toBe('A');
    expect(result.errors?.[0].message).toMatch(/Could not reach the Toothcraft API/);
  });
});

describe('live updates', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    live = new Subject();
    getStreamMock.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  /** "Last 7 days": a range that ends at now */
  function liveRequest() {
    const req = makeRequest([{ refId: 'A', queryType: 'teeth' }]);
    return { ...req, requestId: 'Q1', range: { ...req.range, raw: { from: 'now-7d', to: 'now' } } } as typeof req;
  }
  const message = (): LiveChannelEvent<unknown> => ({ type: LiveChannelEventType.Message, message: {} });
  const flush = () => jest.advanceTimersByTimeAsync(0);

  it('reads the numbers again when Grafana Live reports new events, at most every 1.5 s', async () => {
    fetchMock.mockReturnValue(of({ status: 200, data: SAMPLE_STATS }));
    const seen: Array<{ state?: LoadingState; key?: string }> = [];
    const sub = makeDataSource()
      .query(liveRequest())
      .subscribe((r) => seen.push(r));
    await flush();
    expect(seen).toHaveLength(1);
    expect(seen[0].state).toBe(LoadingState.Streaming);
    expect(getStreamMock).toHaveBeenCalledWith({ scope: 'stream', stream: 'toothcraft', path: 'events' });

    // three events in a burst -> one re-read
    jest.setSystemTime(Date.now() + 1000);
    live.next(message());
    live.next(message());
    live.next(message());
    await jest.advanceTimersByTimeAsync(1500);
    expect(seen).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(seen[1].key).toBe(seen[0].key);

    // the re-read asks up to the new "now"
    const firstTo = new URLSearchParams(fetchMock.mock.calls[0][0].url.split('?')[1]).get('to');
    const secondTo = new URLSearchParams(fetchMock.mock.calls[1][0].url.split('?')[1]).get('to');
    expect(new Date(secondTo!).getTime()).toBeGreaterThan(new Date(firstTo!).getTime());
    sub.unsubscribe();
  });

  it('ignores Live status changes that are not messages', async () => {
    fetchMock.mockReturnValue(of({ status: 200, data: SAMPLE_STATS }));
    const sub = makeDataSource().query(liveRequest()).subscribe();
    await flush();
    live.next({
      type: LiveChannelEventType.Status,
      id: 'x',
      timestamp: 1,
      state: 'connected',
    } as LiveChannelEvent<unknown>);
    await jest.advanceTimersByTimeAsync(2000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    sub.unsubscribe();
  });

  it('does not listen when live updates are off, or the range ends in the past', async () => {
    fetchMock.mockReturnValue(of({ status: 200, data: SAMPLE_STATS }));
    await lastValueFrom(makeDataSource(API, false).query(liveRequest()));
    await lastValueFrom(makeDataSource().query(makeRequest([{ refId: 'A', queryType: 'teeth' }])));
    expect(getStreamMock).not.toHaveBeenCalled();
  });
});

describe('DataSource.testDatasource ("Save & test")', () => {
  it('succeeds and reports how many events there are', async () => {
    fetchMock.mockReturnValue(of({ status: 200, data: SAMPLE_STATS }));
    const result = await makeDataSource().testDatasource();
    expect(result.status).toBe('success');
    expect(result.message).toContain('140 events');
  });

  it('fails with a helpful message when the answer is not JSON', async () => {
    fetchMock.mockReturnValue(of({ status: 200, data: '<html>home page</html>' }));
    const result = await makeDataSource().testDatasource();
    expect(result.status).toBe('error');
    expect(result.message).toMatch(/did not return JSON/);
  });

  it('fails without calling the API when the URL is not valid', async () => {
    const result = await makeDataSource('not a url').testDatasource();
    expect(result.status).toBe('error');
    expect(result.message).toMatch(/valid API URL/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
