import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { CardLayer } from './CardLayer';
import type { CardSpec } from '@stash/card-spec';

vi.mock('../hooks/useFaceClearance', () => ({ useFaceClearance: vi.fn() }));
vi.mock('../hooks/useHandPlacement', () => ({ useHandPlacement: vi.fn() }));

it('updates the local companion independently and replaces it for a new question', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const el = document.createElement('div');
  const root = createRoot(el);
  const onUpdate = vi.fn(), onDismiss = vi.fn();
  const card: CardSpec = { v:1, id:'a', revision:1, title:'Revenue', blocks:[
    { kind:'bar_chart', series:[{label:'Jul',value:10},{label:'Sep',value:20}],unit:'$' }
  ] };
  const show = (current:CardSpec) => act(() => root.render(<CardLayer
    cards={[{card:current, ownerId:'me',ownerName:'Me',isSelf:true}]}
    camera={null} handsEnabled={false} onUpdate={onUpdate} onDismiss={onDismiss}
    seatId="me" drawingDock={null} publishSketch={()=>false} />));
  try {
    show(card);
    expect(el.querySelectorAll('[data-card-id]')).toHaveLength(2);
    const companion = el.querySelector('[data-card-id="a-insight"]')!;
    expect(companion.textContent).toContain('100% increase');
    act(()=>companion.querySelector<HTMLButtonElement>('[aria-label="Minimize card"]')!.click());
    expect(companion.getAttribute('data-presentation')).toBe('minimized');
    act(()=>companion.querySelector<HTMLButtonElement>('[aria-label="Dismiss card"]')!.click());
    expect(el.querySelectorAll('[data-card-id]')).toHaveLength(1);
    expect(el.querySelector('figure')).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
    show({...card,id:'b'});
    expect(el.querySelector('[data-card-id="b-insight"]')).toBeTruthy();
    show({...card,id:'c',blocks:[{kind:'text',paragraphs:['An answer']}]});
    expect(el.querySelectorAll('[data-card-id]')).toHaveLength(1);
  } finally {
    act(()=>root.unmount());
    vi.unstubAllGlobals();
  }
});
