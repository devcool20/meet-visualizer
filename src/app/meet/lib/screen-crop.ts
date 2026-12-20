export type ScreenPoint = { x: number; y: number };

export function gestureFrameCrop(frame: HTMLCanvasElement, points: ScreenPoint[]) {
  if (!points.length) return null;
  const width = frame.width;
  const height = frame.height;
  const start = points[0];
  const bounds = points.reduce((box, point) => ({
    left: Math.min(box.left, point.x), right: Math.max(box.right, point.x),
    top: Math.min(box.top, point.y), bottom: Math.max(box.bottom, point.y),
  }), { left: start.x, right: start.x, top: start.y, bottom: start.y });
  const spanX = bounds.right - bounds.left;
  const spanY = bounds.bottom - bounds.top;
  const cropWidth = Math.min(width, Math.ceil(Math.max(spanX * 1.18, 120)));
  const cropHeight = Math.min(height, Math.ceil(Math.max(spanY * 1.18, 90)));
  const left = Math.round(Math.min(width - cropWidth, Math.max(0, (bounds.left + bounds.right - cropWidth) / 2)));
  const top = Math.round(Math.min(height - cropHeight, Math.max(0, (bounds.top + bounds.bottom - cropHeight) / 2)));
  const scale = Math.min(1, 1200 / Math.max(cropWidth, cropHeight));
  const crop = document.createElement('canvas');
  crop.width = Math.max(1, Math.round(cropWidth * scale));
  crop.height = Math.max(1, Math.round(cropHeight * scale));
  const context = crop.getContext('2d');
  if (!context) return null;
  context.drawImage(frame, left, top, cropWidth, cropHeight, 0, 0, crop.width, crop.height);
  return crop;
}
