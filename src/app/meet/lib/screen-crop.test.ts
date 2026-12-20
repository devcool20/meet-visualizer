import { expect, it, vi } from 'vitest';
import { gestureFrameCrop } from './screen-crop';

it('crops the padded rectangle surrounding the entire gesture from the clean frame', () => {
  const frame = document.createElement('canvas');
  frame.width = 1280;
  frame.height = 720;
  const drawImage = vi.fn();
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  try {
    expect(gestureFrameCrop(frame, [])).toBeNull();
    const crop = gestureFrameCrop(frame, [{ x: 100, y: 200 }, { x: 300, y: 400 }, { x: 120, y: 220 }]);
    expect(crop?.width).toBe(236);
    expect(crop?.height).toBe(236);
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(frame, 82, 182, 236, 236, 0, 0, 236, 236);
  } finally {
    context.mockRestore();
  }
});
