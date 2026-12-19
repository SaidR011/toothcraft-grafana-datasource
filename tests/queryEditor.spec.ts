import { test, expect } from '@grafana/plugin-e2e';
import { SAMPLE_STATS } from '../src/testdata';

const STATS_REQUEST = /\/stats\?/;

test('query editor shows the three options', async ({ panelEditPage, readProvisionedDataSource }) => {
  const ds = await readProvisionedDataSource({ fileName: 'datasources.yml' });
  await panelEditPage.datasource.set(ds.name);
  const row = panelEditPage.getQueryEditorRow('A');
  await expect(row.getByText('Events over time')).toBeVisible();
  await expect(row.getByRole('combobox', { name: /Tooth/ })).toBeVisible();
  await expect(row.getByText('Only demo')).toBeVisible();
});

test('per-tooth summary is shown as a table', async ({ panelEditPage, readProvisionedDataSource, page }) => {
  await page.route(STATS_REQUEST, (route) => route.fulfill({ status: 200, json: SAMPLE_STATS }));
  const ds = await readProvisionedDataSource({ fileName: 'datasources.yml' });
  await panelEditPage.datasource.set(ds.name);
  await panelEditPage.setVisualization('Table');
  // Grafana's radio buttons are clicked through their (invisible) input.
  await panelEditPage.getQueryEditorRow('A').getByRole('radio', { name: 'Per-tooth summary' }).check();
  await expect(panelEditPage.panel.fieldNames).toContainText(['Tooth', 'Students', 'Tutorials opened']);
  await expect(panelEditPage.panel.data).toContainText(['Maxillary central incisor']);
});
