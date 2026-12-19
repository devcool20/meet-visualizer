import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { vaultRequest } from '@/lib/vaults';
import { VaultAnswerFeedback } from './VaultAnswerFeedback';

vi.mock('@/lib/vaults', () => ({ vaultRequest: vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('reports a category and card ID, then prevents duplicate submissions', async () => {
  const token = async () => 'test-token';
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => root.render(<VaultAnswerFeedback cardId="test-card" token={token} />));
  try {
    const button = Array.from(container.querySelectorAll('button')).find(item => item.textContent === 'Wrong values');
    await act(async () => button?.click());
    expect(vaultRequest).toHaveBeenCalledExactlyOnceWith(token, '/answer-feedback', {
      method: 'POST', body: JSON.stringify({ cardId: 'test-card', reason: 'wrong_values' }),
    });
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Issue recorded for review.');
  } finally {
    act(() => root.unmount());
  }
});
