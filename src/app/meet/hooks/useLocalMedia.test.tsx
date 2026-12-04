import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useLocalMedia, type UseLocalMediaResult } from './useLocalMedia';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let current: UseLocalMediaResult;
const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
function fixture() {
  const track = { kind: 'video', enabled: true, stop: vi.fn(), getSettings: () => ({ deviceId: 'camera' }) };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [] } as unknown as MediaStream;
  return { track, stream };
}
async function mount(getUserMedia: () => Promise<MediaStream>) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia, enumerateDevices: async () => [], addEventListener: vi.fn(), removeEventListener: vi.fn(),
  } });
  const host = document.createElement('div');
  root = createRoot(host);
  function Probe() { current = useLocalMedia(); return null; }
  await act(async () => root!.render(createElement(Probe)));
}
afterEach(async () => {
  await act(async () => root?.unmount());
  if (original) Object.defineProperty(navigator, 'mediaDevices', original);
  else Reflect.deleteProperty(navigator, 'mediaDevices');
});
describe('local meeting device release', () => {
  it('stops acquired tracks immediately without reopening devices on rerender', async () => {
    const { track, stream } = fixture(), acquire = vi.fn(async () => stream);
    await mount(acquire);
    expect(current.stream).toBe(stream);
    await act(async () => current.stop());
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(current.stream).toBeNull();
    expect(acquire).toHaveBeenCalledTimes(1);
    expect(current.camOn).toBe(false);
  });
  it('releases a late permission result after the user has left', async () => {
    const { track, stream } = fixture();
    let resolve!: (stream: MediaStream) => void;
    await mount(() => new Promise(r => { resolve = r; }));
    await act(async () => current.stop());
    await act(async () => resolve(stream));
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(current.stream).toBeNull();
  });
});
