import { test, expect } from '@grafana/plugin-e2e';
import { DEFAULT_API_URL } from '../src/types';
import { SAMPLE_STATS } from '../src/testdata';

// Requests from the plugin go through Grafana's data proxy to ".../stats?from=...".
// page.route() takes a pattern; saveAndTest({ path }) looks for this text in the URL.
const STATS_REQUEST = /\/stats\?/;
const STATS_PATH = '/stats?';

test('config page shows the API URL and the developer credit', async ({
  createDataSourceConfigPage,
  readProvisionedDataSource,
  page,
}) => {
  const ds = await readProvisionedDataSource({ fileName: 'datasources.yml' });
  await createDataSourceConfigPage({ type: ds.type });
  await expect(page.getByRole('textbox', { name: /API URL/ })).toHaveValue(DEFAULT_API_URL);
  await expect(page.getByTestId('toothcraft-credit')).toHaveText('Developed by Said Rustamov');
  // the secret token field: a saved token is never shown again
  await expect(page.getByText('Stats token', { exact: true })).toBeVisible();
});

test('"Save & test" succeeds when the API answers', async ({
  createDataSourceConfigPage,
  readProvisionedDataSource,
  page,
}) => {
  const ds = await readProvisionedDataSource({ fileName: 'datasources.yml' });
  const configPage = await createDataSourceConfigPage({ type: ds.type });
  await page.route(STATS_REQUEST, (route) => route.fulfill({ status: 200, json: SAMPLE_STATS }));
  await expect(configPage.saveAndTest({ path: STATS_PATH })).toBeOK();
  await expect(configPage).toHaveAlert('success', { hasText: 'Connected to the Toothcraft API' });
});

test('"Save & test" explains when the API cannot be reached', async ({
  createDataSourceConfigPage,
  readProvisionedDataSource,
  page,
}) => {
  const ds = await readProvisionedDataSource({ fileName: 'datasources.yml' });
  const configPage = await createDataSourceConfigPage({ type: ds.type });
  await page.route(STATS_REQUEST, (route) => route.fulfill({ status: 502, json: { message: 'Bad Gateway' } }));
  await expect(configPage.saveAndTest({ path: STATS_PATH })).not.toBeOK();
  await expect(configPage).toHaveAlert('error', { hasText: 'Could not reach the Toothcraft API' });
});
