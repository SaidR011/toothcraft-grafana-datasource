import React from 'react';
import { render, screen } from '@testing-library/react';
import { DataSourceSettings } from '@grafana/data';
import { ConfigEditor } from './ConfigEditor';
import { DEFAULT_API_URL, ToothcraftOptions } from '../types';

function makeOptions(jsonData: ToothcraftOptions) {
  return { jsonData, secureJsonFields: {} } as unknown as DataSourceSettings<ToothcraftOptions>;
}

describe('ConfigEditor', () => {
  it('shows the developer credit', () => {
    render(<ConfigEditor options={makeOptions({ apiUrl: DEFAULT_API_URL })} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Developed by Said Rustamov')).toBeInTheDocument();
  });

  it('fills in the Toothcraft API URL for a new data source', () => {
    const onOptionsChange = jest.fn();
    render(<ConfigEditor options={makeOptions({})} onOptionsChange={onOptionsChange} />);
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({ jsonData: expect.objectContaining({ apiUrl: DEFAULT_API_URL }) })
    );
    expect(screen.getByRole('textbox', { name: /API URL/ })).toHaveValue(DEFAULT_API_URL);
  });
});
