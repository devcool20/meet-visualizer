import { expect, it, vi } from 'vitest';
import { sharedFrameCrop } from './screen-crop';

it('maps the release point into the shared frame and excludes letterbox pixels', () => {
  const video = document.createElement('video');
  Object.defineProperties(video, {
    videoWidth: { value: 1920 }, videoHeight: { value: 1080 }, readyState: { value: 2 },
  });
  vi.spyOn(video, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 960, 640));
  const drawImage = vi.fn();
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  try {
    expect(sharedFrameCrop(video, 500, 55)).toBeNull();
    expect(sharedFrameCrop(video, 600, 350)?.width).toBe(960);
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(video, 680, 220, 960, 640, 0, 0, 960, 640);
  } finally {
    context.mockRestore();
  }
});
