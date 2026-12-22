import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { CaptionsOverlay } from './CaptionsOverlay';

let mockState: any;

vi.mock('../MeetingProvider', () => ({
  useMeetingContext: () => mockState,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('shows only the single latest caption and replaces the previous one', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  mockState = {
    captionsOn: true,
    captions: [{ key: '1', id: 'u1', name: 'Divyanshu', text: 'First caption', final: true, at: 1 }],
  };
  await act(async () => root.render(<CaptionsOverlay />));
  expect(container.querySelectorAll('.room-caption-pill')).toHaveLength(1);
  expect(container.textContent).toContain('First caption');

  mockState = {
    captionsOn: true,
    captions: [
      { key: '1', id: 'u1', name: 'Divyanshu', text: 'First caption', final: true, at: 1 },
      { key: '2', id: 'u1', name: 'Divyanshu', text: 'Gross margin', final: false, at: 2 },
    ],
  };
  await act(async () => root.render(<CaptionsOverlay />));
  expect(container.querySelectorAll('.room-caption-pill')).toHaveLength(1);
  expect(container.textContent).not.toContain('First caption');
  expect(container.textContent).toContain('Gross margin');

  await act(async () => root.unmount());
  container.remove();
});
