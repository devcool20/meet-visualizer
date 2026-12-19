export function sharedFrameCrop(video: HTMLVideoElement, clientX: number, clientY: number) {
  const bounds = video.getBoundingClientRect();
  const { videoWidth, videoHeight } = video;
  if (!videoWidth || !videoHeight || !bounds.width || !bounds.height || video.readyState < 2) return null;

  const scale = Math.min(bounds.width / videoWidth, bounds.height / videoHeight);
  const x = (clientX - bounds.left - (bounds.width - videoWidth * scale) / 2) / scale;
  const y = (clientY - bounds.top - (bounds.height - videoHeight * scale) / 2) / scale;
  if (x < 0 || y < 0 || x >= videoWidth || y >= videoHeight) return null;

  const width = Math.min(videoWidth, 960);
  const height = Math.min(videoHeight, 640);
  const left = Math.min(Math.max(0, Math.round(x - width / 2)), videoWidth - width);
  const top = Math.min(Math.max(0, Math.round(y - height / 2)), videoHeight - height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(video, left, top, width, height, 0, 0, width, height);
  return canvas;
}
