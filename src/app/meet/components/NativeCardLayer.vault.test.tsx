import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { NativeCardLayer } from './NativeCardLayer';
const fixture = vi.hoisted(() => ({ props: null as any, context: null as any }));
vi.mock('../MeetingProvider', () => ({ useMeetingContext: () => fixture.context }));
vi.mock('./CardLayer', () => ({ CardLayer: (props: unknown) => { fixture.props = props; return null; } }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('uses the shared interaction layer for a private answer without publishing its geometry', () => {
  const updatePrivate = vi.fn(); const updatePublic = vi.fn(); const clearPrivate = vi.fn();
  const card = { v: 1, id: 'private', revision: 1, title: 'Q3 losses', blocks: [{ kind: 'text', paragraphs: ['Private answer'] }] };
  fixture.context = { roomCards: [], selfId: 'host', displayName: 'Host', preview: null, media: { camOn: false }, sketches: {},
    publishSketch: vi.fn(), stash: { card: { ...card, id: 'public' }, updateOnAir: updatePublic, dismiss: vi.fn() },
    vault: { selected: { id: 'vault' }, answer: { card, sources: [] }, updateCard: updatePrivate, clearAnswer: clearPrivate } };
  const container = document.createElement('div'); const root = createRoot(container);
  act(() => root.render(<NativeCardLayer drawingDock={null} />));
  expect(fixture.props.cards.map((entry: any) => entry.card.id)).toEqual(['private']);
  expect(fixture.props.cards[0].renderContent).toBeTypeOf('function');
  fixture.props.onUpdate({ roomPresentation: 'minimized' }); fixture.props.onDismiss();
  expect(updatePrivate).toHaveBeenCalledWith({ roomPresentation: 'minimized' });
  expect(clearPrivate).toHaveBeenCalled(); expect(updatePublic).not.toHaveBeenCalled();
  fixture.context.stash.phase = 'generating';
  act(() => root.render(<NativeCardLayer drawingDock={null} />));
  expect(fixture.props.cards).toEqual([expect.objectContaining({
    pending: true, ownerId: 'host', card: expect.objectContaining({ visibility: 'private', blocks: [] }),
  })]);
  fixture.context.stash.phase = 'idle';
  act(() => root.render(<NativeCardLayer drawingDock={null} />));
  expect(fixture.props.cards[0]).toMatchObject({ ownerId: 'host', card: { id: 'private' } });
  act(() => root.unmount());
});
