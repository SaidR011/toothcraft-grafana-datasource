import { DataSourcePlugin } from '@grafana/data';
import { DataSource } from './datasource';
import { ConfigEditor } from './components/ConfigEditor';
import { QueryEditor } from './components/QueryEditor';
import { ToothcraftQuery, ToothcraftOptions } from './types';

export const plugin = new DataSourcePlugin<DataSource, ToothcraftQuery, ToothcraftOptions>(DataSource)
  .setConfigEditor(ConfigEditor)
  .setQueryEditor(QueryEditor);
