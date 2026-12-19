import { getBackendSrv, getTemplateSrv } from '@grafana/runtime';
import {
  CoreApp,
  DataQueryError,
  DataQueryRequest,
  DataQueryResponse,
  DataSourceApi,
  DataSourceInstanceSettings,
  DataFrame,
  ScopedVars,
  TestDataSourceResponse,
} from '@grafana/data';
import { lastValueFrom } from 'rxjs';

import { DEFAULT_API_URL, DEFAULT_QUERY, StatsResponse, ToothcraftOptions, ToothcraftQuery } from './types';
import { buildSearchParams, describeError, isValidApiUrl, parseStats, toFrame } from './convert';

/** Teeth to offer in the query editor if the API can't be asked for them. */
export const KNOWN_TEETH = [
  'maxillary-central-incisor',
  'maxillary-first-premolar',
  'mandibular-first-premolar',
  'mandibular-second-premolar',
];

export class DataSource extends DataSourceApi<ToothcraftQuery, ToothcraftOptions> {
  /** Grafana's data proxy address for this data source. */
  proxyUrl: string;
  /** The API address typed on the configuration page (used in messages). */
  apiUrl: string;
  private teethPromise?: Promise<string[]>;

  constructor(instanceSettings: DataSourceInstanceSettings<ToothcraftOptions>) {
    super(instanceSettings);
    this.proxyUrl = instanceSettings.url ?? '';
    this.apiUrl = instanceSettings.jsonData.apiUrl || DEFAULT_API_URL;
  }

  getDefaultQuery(_: CoreApp): Partial<ToothcraftQuery> {
    return DEFAULT_QUERY;
  }

  filterQuery(query: ToothcraftQuery): boolean {
    return !query.hide;
  }

  /** Lets the tooth filter use dashboard variables such as $tooth. */
  applyTemplateVariables(query: ToothcraftQuery, scopedVars: ScopedVars): ToothcraftQuery {
    return {
      ...query,
      tooth: query.tooth ? getTemplateSrv().replace(query.tooth, scopedVars) : query.tooth,
    };
  }

  /**
   * Calls /api/stats through Grafana's data proxy. The "stats" route in
   * plugin.json forwards it to the API URL from the configuration page.
   */
  async fetchStats(params: URLSearchParams): Promise<StatsResponse> {
    const response = await lastValueFrom(
      getBackendSrv().fetch<unknown>({
        url: `${this.proxyUrl}/stats?${params.toString()}`,
        method: 'GET',
        // We show our own, clearer error message in the panel instead.
        showErrorAlert: false,
      })
    );
    return parseStats(response.data);
  }

  async query(options: DataQueryRequest<ToothcraftQuery>): Promise<DataQueryResponse> {
    const from = options.range.from.valueOf();
    const to = options.range.to.valueOf();
    const data: DataFrame[] = [];
    const errors: DataQueryError[] = [];

    const targets = options.targets.filter((t) => !t.hide);
    await Promise.all(
      targets.map(async (target) => {
        const query = this.applyTemplateVariables({ ...DEFAULT_QUERY, ...target }, options.scopedVars);
        try {
          const stats = await this.fetchStats(buildSearchParams(query, from, to));
          data.push(toFrame(stats, query));
        } catch (err) {
          errors.push({ refId: target.refId, message: describeError(err, this.apiUrl) });
        }
      })
    );

    return { data, errors: errors.length ? errors : undefined };
  }

  /** The list of teeth for the query editor's dropdown. */
  getTeeth(): Promise<string[]> {
    if (!this.teethPromise) {
      const to = Date.now();
      const from = to - 365 * 24 * 60 * 60 * 1000;
      this.teethPromise = this.fetchStats(buildSearchParams({ demo: 'include' }, from, to))
        .then((stats) => {
          const found = stats.teeth.map((t) => t.tooth);
          return Array.from(new Set([...found, ...KNOWN_TEETH])).sort();
        })
        .catch(() => KNOWN_TEETH);
    }
    return this.teethPromise;
  }

  /** Runs when you click "Save & test" on the configuration page. */
  async testDatasource(): Promise<TestDataSourceResponse> {
    if (!isValidApiUrl(this.apiUrl)) {
      return {
        status: 'error',
        message: 'Enter a valid API URL that starts with http:// or https://, for example ' + DEFAULT_API_URL,
      };
    }
    try {
      const to = Date.now();
      const from = to - 30 * 24 * 60 * 60 * 1000;
      const stats = await this.fetchStats(buildSearchParams({ demo: 'include' }, from, to));
      const events = stats.totals?.events ?? stats.events_over_time.reduce((sum, r) => sum + r.total, 0);
      return {
        status: 'success',
        message: `Connected to the Toothcraft API. It has ${events} events from the last 30 days.`,
      };
    } catch (err) {
      return {
        status: 'error',
        message: describeError(err, this.apiUrl),
      };
    }
  }
}
