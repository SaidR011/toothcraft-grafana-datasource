import { DataSourceJsonData } from '@grafana/data';
import { DataQuery } from '@grafana/schema';

/** The address of the Toothcraft statistics API. */
export const DEFAULT_API_URL = 'https://toothcraftx.vercel.app/api/stats';

/** What a query shows. */
export type QueryType = 'events' | 'funnel' | 'teeth';

/** Which demo data the API should use. */
export type DemoMode = 'include' | 'exclude' | 'only';

/** Value of the tooth filter that means "every tooth". */
export const ALL_TEETH = '';

/** One query, as saved in a dashboard panel. */
export interface ToothcraftQuery extends DataQuery {
  queryType: QueryType;
  /** A tooth id such as "maxillary-central-incisor", or ALL_TEETH. */
  tooth?: string;
  demo?: DemoMode;
}

export const DEFAULT_QUERY: Partial<ToothcraftQuery> = {
  queryType: 'events',
  tooth: ALL_TEETH,
  demo: 'include',
};

/** Settings saved on the data source's configuration page. */
export interface ToothcraftOptions extends DataSourceJsonData {
  apiUrl?: string;
  /** Update panels by themselves when new events arrive (Grafana Live). Missing = on. */
  liveUpdates?: boolean;
}

/**
 * Secret settings: Grafana keeps them encrypted on its server and never sends them to the browser.
 * The data proxy adds the token to each /api/stats request (see the "stats" route in plugin.json).
 */
export interface ToothcraftSecureData {
  /** The same value as STATS_TOKEN in the Toothcraft website's Vercel settings. */
  statsToken?: string;
}

/* ---- Shape of the JSON that /api/stats returns ---- */

export interface EventsRow {
  time: string;
  tutorial_open: number;
  step_open: number;
  step_finish: number;
  leave: number;
  total: number;
}

export interface StepRow {
  tooth: string;
  step: number;
  step_id: string;
  started: number;
  finished: number;
  quit: number;
  left: number;
  finish_rate: number;
  quit_rate: number;
  avg_minutes: number | null;
}

export interface ToothRow {
  tooth: string;
  students: number;
  tutorials_opened: number;
  steps_finished: number;
}

export interface StatsResponse {
  range?: { from: string; to: string; interval: string };
  totals?: Record<string, number>;
  events_over_time: EventsRow[];
  steps: StepRow[];
  teeth: ToothRow[];
}
