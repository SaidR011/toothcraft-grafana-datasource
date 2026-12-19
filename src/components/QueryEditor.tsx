import React, { useEffect, useMemo, useState } from 'react';
import { QueryEditorProps, SelectableValue } from '@grafana/data';
import { Combobox, ComboboxOption, InlineField, RadioButtonGroup, Stack } from '@grafana/ui';
import { DataSource, KNOWN_TEETH } from '../datasource';
import { ALL_TEETH, DEFAULT_QUERY, DemoMode, QueryType, ToothcraftOptions, ToothcraftQuery } from '../types';
import { toothLabel } from '../convert';

type Props = QueryEditorProps<DataSource, ToothcraftQuery, ToothcraftOptions>;

const SHOW_OPTIONS: Array<SelectableValue<QueryType>> = [
  { label: 'Events over time', value: 'events', description: 'Time series of tutorial and step events' },
  { label: 'Step funnel', value: 'funnel', description: 'Table of how many students start, finish or quit each step' },
  { label: 'Per-tooth summary', value: 'teeth', description: 'Table with one row per tooth' },
];

const DEMO_OPTIONS: Array<SelectableValue<DemoMode>> = [
  { label: 'Include', value: 'include', description: 'Real and demo data' },
  { label: 'Exclude', value: 'exclude', description: 'Only real data' },
  { label: 'Only demo', value: 'only', description: 'Only demo data' },
];

// The dropdown needs a non-empty value for "All teeth".
const ALL_OPTION = '__all__';

export function QueryEditor({ query, onChange, onRunQuery, datasource }: Props) {
  const [teeth, setTeeth] = useState<string[]>(KNOWN_TEETH);

  useEffect(() => {
    let active = true;
    datasource.getTeeth().then((list) => active && setTeeth(list));
    return () => {
      active = false;
    };
  }, [datasource]);

  const queryType = query.queryType ?? DEFAULT_QUERY.queryType!;
  const demo = query.demo ?? DEFAULT_QUERY.demo!;
  const tooth = query.tooth || ALL_TEETH;

  const toothOptions = useMemo<Array<ComboboxOption<string>>>(() => {
    const ids = tooth && !teeth.includes(tooth) ? [...teeth, tooth] : teeth;
    return [{ label: 'All teeth', value: ALL_OPTION }, ...ids.map((id) => ({ label: toothLabel(id), value: id }))];
  }, [teeth, tooth]);

  const update = (changes: Partial<ToothcraftQuery>) => {
    onChange({ ...query, ...changes });
    onRunQuery();
  };

  return (
    <Stack direction="row" gap={1} wrap="wrap">
      <InlineField label="Show" labelWidth={14} tooltip="What the API data should become in Grafana">
        <RadioButtonGroup<QueryType>
          options={SHOW_OPTIONS}
          value={queryType}
          onChange={(value) => update({ queryType: value })}
        />
      </InlineField>

      <InlineField label="Tooth" labelWidth={14} tooltip="Only count events for one tooth, or all teeth">
        <Combobox<string>
          id="query-editor-tooth"
          options={toothOptions}
          value={tooth || ALL_OPTION}
          width={32}
          createCustomValue
          onChange={(option) => update({ tooth: !option || option.value === ALL_OPTION ? ALL_TEETH : option.value })}
        />
      </InlineField>

      <InlineField label="Demo data" labelWidth={14} tooltip="Whether to count demo (sample) events">
        <RadioButtonGroup<DemoMode>
          options={DEMO_OPTIONS}
          value={demo}
          onChange={(value) => update({ demo: value })}
        />
      </InlineField>
    </Stack>
  );
}
