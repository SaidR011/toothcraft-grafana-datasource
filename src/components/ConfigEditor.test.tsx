import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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

  it('has a stats token field that never shows a saved token', () => {
    const options = { ...makeOptions({ apiUrl: DEFAULT_API_URL }), secureJsonFields: { statsToken: true } };
    render(<ConfigEditor options={options as never} onOptionsChange={jest.fn()} />);
    const field = screen.getByLabelText(/Stats token/);
    expect(field).toHaveValue('configured');
    expect(field).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  });

  it('keeps a typed token in the secure settings, not the normal ones', () => {
    const onOptionsChange = jest.fn();
    render(<ConfigEditor options={makeOptions({ apiUrl: DEFAULT_API_URL })} onOptionsChange={onOptionsChange} />);
    fireEvent.change(screen.getByLabelText(/Stats token/), { target: { value: ' test-token-value ' } });
    const saved = onOptionsChange.mock.calls.at(-1)[0];
    expect(saved.secureJsonData).toEqual({ statsToken: 'test-token-value' });
    expect(JSON.stringify(saved.jsonData)).not.toContain('test-token-value');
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
