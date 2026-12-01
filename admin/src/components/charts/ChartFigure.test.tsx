import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { ChartFigure } from './ChartFigure';

const summary = 'Matches started per hour, the last 24 hours: 13 matches started. 23 buckets are not recorded.';

it('labels the focusable region with the summary and keeps the table reachable', async () => {
  const user = userEvent.setup();
  render(
    <ChartFigure
      summary={summary}
      legend={[{ label: 'Matches started', tone: 'primary' }, { label: 'Not recorded', tone: null, note: 'dashed gap' }]}
      table={{ caption: 'Matches started per bucket (UTC)', headers: ['Bucket (UTC)', 'Matches started'], rows: [['11-23 09:00 UTC', '4'], ['11-23 10:00 UTC', 'Not recorded']] }}
    >
      <canvas role="img" aria-label={summary} />
    </ChartFigure>,
  );

  const region = screen.getByRole('group', { name: summary });
  expect(region).toHaveAttribute('tabindex', '0');
  await user.tab();
  expect(region).toHaveFocus();
  expect(screen.getByRole('img', { name: summary })).toBeInTheDocument();
  expect(screen.getByText(summary, { selector: 'p' })).toBeInTheDocument();

  expect(screen.getByRole('table', { name: 'Matches started per bucket (UTC)' })).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'Not recorded' })).toBeInTheDocument();
  expect(screen.getByText('dashed gap')).toBeInTheDocument();
});
