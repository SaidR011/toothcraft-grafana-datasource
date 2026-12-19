import React, { ChangeEvent, useEffect } from 'react';
import { DataSourcePluginOptionsEditorProps } from '@grafana/data';
import { Box, Field, Input, Stack, Switch, Text } from '@grafana/ui';
import { DEFAULT_API_URL, ToothcraftOptions } from '../types';
import { isValidApiUrl } from '../convert';

interface Props extends DataSourcePluginOptionsEditorProps<ToothcraftOptions> {}

export function ConfigEditor(props: Props) {
  const { onOptionsChange, options } = props;
  const { jsonData } = options;

  // A new data source starts with the Toothcraft API address filled in.
  useEffect(() => {
    if (jsonData.apiUrl === undefined) {
      onOptionsChange({ ...options, jsonData: { ...jsonData, apiUrl: DEFAULT_API_URL } });
    }
    // Only needed once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onApiUrlChange = (event: ChangeEvent<HTMLInputElement>) => {
    onOptionsChange({ ...options, jsonData: { ...jsonData, apiUrl: event.target.value.trim() } });
  };

  const apiUrl = jsonData.apiUrl ?? DEFAULT_API_URL;
  const invalid = !isValidApiUrl(apiUrl);

  return (
    <Stack direction="column" gap={2}>
      <Box>
        <Text element="h3">Toothcraft Analytics</Text>
        <Text color="secondary">
          Reads tutorial statistics from the Toothcraft stats API and shows them in Grafana.
        </Text>
      </Box>

      <Field
        label="API URL"
        description="Full address of the Toothcraft stats endpoint."
        invalid={invalid}
        error={invalid ? 'Enter an address that starts with http:// or https://' : undefined}
      >
        <Input
          id="config-editor-api-url"
          value={apiUrl}
          onChange={onApiUrlChange}
          placeholder={DEFAULT_API_URL}
          width={60}
        />
      </Field>

      <Field
        label="Live updates"
        description="Panels update by themselves a few seconds after a student opens or finishes a step (Grafana Live). Needs the live bridge from docker compose; see the README."
      >
        <Switch
          id="config-editor-live"
          value={jsonData.liveUpdates !== false}
          onChange={(e) =>
            onOptionsChange({ ...options, jsonData: { ...jsonData, liveUpdates: e.currentTarget.checked } })
          }
        />
      </Field>

      <Box borderStyle="solid" borderColor="weak" padding={2}>
        <Text element="p" weight="medium" data-testid="toothcraft-credit">
          Developed by Said Rustamov
        </Text>
      </Box>
    </Stack>
  );
}
