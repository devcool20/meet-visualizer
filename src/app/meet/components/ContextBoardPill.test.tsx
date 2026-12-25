import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ContextBoardPill } from './ContextBoardPill';

const generateFrom = vi.fn();
let mockContext: any;

vi.mock('../MeetingProvider', () => ({
  useMeetingContext: () => mockContext,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('renders streaming partial preview, expands signals, and triggers one-click asks', async () => {
  generateFrom.mockClear();
  mockContext = {
    sessionContext: {
      speechBrief: {
        topics: ['Gross Margin'],
        entities: ['Acme'],
        metrics: ['NRR'],
        decisions: ['Ship Q1 pricing'],
        openQuestions: ['What is enterprise churn?'],
        digest: 'Gross Margin · NRR',
      },
    },
    vault: {
      partial: { title: 'Gross margin trend', summary: 'Expanded from 64% to 82.1%.' },
      priorMeetings: [{ title: 'Kickoff call', endedAt: '2026-12-20T10:00:00Z', keyCards: [], decisions: ['Send proposal'], openQuestions: ['Confirm SLA?'], entities: [] }],
    },
    stash: { generateFrom },
  };

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => root.render(<ContextBoardPill />));
  expect(container.querySelector('[data-testid="vault-partial-preview"]')?.textContent).toContain('Gross margin trend');

  const pillButton = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.includes('Context') && b.textContent?.includes('5 signals'),
  );
  expect(pillButton).toBeDefined();

  await act(async () => { pillButton!.click(); });
  expect(container.textContent).toContain('Gross Margin');
  const qButton = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('What is enterprise churn?'));
  expect(qButton).toBeDefined();

  await act(async () => { qButton!.click(); });
  expect(generateFrom).toHaveBeenCalledWith('What is enterprise churn?', { topicLabel: 'What is enterprise churn?' });

  await act(async () => root.unmount());
  container.remove();
});

it('shows a quiet Listening pill when contextOn is true before signals arrive', async () => {
  mockContext = {
    contextOn: true,
    sessionContext: {},
    vault: { partial: undefined, priorMeetings: [] },
    stash: { generateFrom },
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<ContextBoardPill />));
  expect(container.textContent).toContain('Context');
  expect(container.textContent).toContain('Listening');
  await act(async () => root.unmount());
  container.remove();
});
