import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { App } from '../App';
import { MarkdownPreview } from '../features/preview/MarkdownPreview';

describe('IssueMint app', () => {
  it('renders the complete Bug Report preset and live YAML', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Bug Report' })).toBeInTheDocument();
    expect(screen.getByTestId('validation-status')).toHaveTextContent('Ready to export');

    const generated = parse((screen.getByTestId('yaml-output') as HTMLTextAreaElement).value) as {
      name: string;
      body: Array<{ type: string }>;
    };
    expect(generated.name).toBe('Bug Report');
    expect(generated.body.map((field) => field.type)).toEqual(
      expect.arrayContaining(['markdown', 'textarea', 'checkboxes']),
    );
  });

  it('adds and edits an input through the visual builder', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByTestId('add-input'));
    const cards = screen.getAllByTestId('field-card');
    const newCard = cards.at(-1);
    expect(newCard).toBeDefined();
    if (!newCard) return;

    await user.clear(within(newCard).getByTestId('field-label'));
    await user.type(within(newCard).getByTestId('field-label'), 'Affected component');
    await user.clear(within(newCard).getByTestId('field-id'));
    await user.type(within(newCard).getByTestId('field-id'), 'affected_component');

    const generated = parse((screen.getByTestId('yaml-output') as HTMLTextAreaElement).value) as {
      body: Array<{ type: string; id?: string; attributes?: { label?: string } }>;
    };
    expect(generated.body).toContainEqual(
      expect.objectContaining({
        type: 'input',
        id: 'affected_component',
        attributes: expect.objectContaining({ label: 'Affected component' }),
      }),
    );
  });

  it('renders imported Markdown without creating raw HTML or unsafe links', () => {
    const { container } = render(
      <MarkdownPreview source={'<img src=x onerror=alert(1)>\n[unsafe](javascript:evil)'} />,
    );

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(container).toHaveTextContent('unsafe');
  });
});
