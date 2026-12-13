import type { RoomPlacement } from "./card-layout";

/** Convert decoded-frame coordinates to the covered camera's viewport pixels. */
export function cameraProjection(video: HTMLVideoElement) {
  const box = video.getBoundingClientRect();
  const scale = Math.max(
    box.width / video.videoWidth,
    box.height / video.videoHeight,
  );
  const width = video.videoWidth * scale,
    height = video.videoHeight * scale;
  const x = box.left + (box.width - width) / 2,
    y = box.top + (box.height - height) / 2;
  const mirrored = video.dataset.camera === "self" || video.dataset.camera === "peer";
  return (point: RoomPlacement) => ({
    x: x + (mirrored ? 1 - point.x : point.x) * width,
    y: y + point.y * height,
  });
}
