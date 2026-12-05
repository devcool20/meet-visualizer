import { useEffect, type RefObject } from "react";
import { cameraProjection } from "../lib/camera-projection";

type FaceBox = { x: number; y: number; w: number; h: number };

export function useFaceClearance(
  root: RefObject<HTMLDivElement>,
  enabled: boolean,
) {
  useEffect(() => {
    const layer = root.current;
    if (!enabled || !layer) return;
    const stage = layer.parentElement;
    const worker = new Worker(
      new URL("../lib/hand.worker.ts", import.meta.url),
      { type: "module" },
    );
    const detections = new Map<
      HTMLVideoElement,
      { time: number; boxes: FaceBox[] }
    >();
    const frameTimes = new WeakMap<HTMLVideoElement, number>();
    let stopped = false,
      ready = false,
      busy = false,
      index = 0,
      source: HTMLVideoElement | undefined;
    function paint() {
      const faces: DOMRect[] = [];
      for (const [video, { boxes, time }] of detections) {
        if (!video.isConnected || performance.now() - time > 650) {
          detections.delete(video);
          continue;
        }
        const project = cameraProjection(video),
          tile = video.getBoundingClientRect();
        for (const { x, y, w, h } of boxes) {
          const a = project({ x, y }),
            b = project({ x: x + w, y: y + h });
          const left = Math.max(tile.left, Math.min(a.x, b.x) - 18),
            right = Math.min(tile.right, Math.max(a.x, b.x) + 18);
          const top = Math.max(tile.top, a.y - 20),
            bottom = Math.min(tile.bottom, b.y + 20);
          if (right > left && bottom > top)
            faces.push(new DOMRect(left, top, right - left, bottom - top));
        }
      }
      for (const card of layer!.querySelectorAll<HTMLElement>(
        ".stage-fact-position",
      )) {
        const box = card.getBoundingClientRect();
        card.dataset.faceCovered = String(
          faces.some(
            (face) =>
              box.right > face.left &&
              box.left < face.right &&
              box.bottom > face.top &&
              box.top < face.bottom,
          ),
        );
      }
    }
    worker.onmessage = ({ data }) => {
      busy = false;
      if (data.type === "ready") ready = true;
      if (data.type === "error") {
        ready = false;
        detections.clear();
      }
      if (data.type === "faces" && source?.isConnected) {
        const expires =
          performance.now() - (detections.get(source)?.time ?? -Infinity) > 450;
        if (data.boxes.length || expires)
          detections.set(source, {
            time: performance.now(),
            boxes: data.boxes,
          });
      }
      paint();
    };
    const timer = window.setInterval(async () => {
      if (!ready || busy || document.hidden) return;
      const cameras = [
        ...(stage?.querySelectorAll<HTMLVideoElement>(
          ".native-lead video[data-camera], .native-grid video[data-camera]",
        ) ?? []),
      ].filter(
        (video) =>
          video.readyState >= 2 && frameTimes.get(video) !== video.currentTime,
      );
      if (!cameras.length) {
        paint();
        return;
      }
      const video = cameras[index++ % cameras.length];
      source = video;
      frameTimes.set(video, video.currentTime);
      busy = true;
      try {
        const image = await createImageBitmap(video, {
          resizeWidth: 320,
          resizeHeight: Math.max(
            1,
            Math.round((video.videoHeight * 320) / video.videoWidth),
          ),
        });
        if (stopped) image.close();
        else
          worker.postMessage(
            { type: "frame", image, time: performance.now() },
            [image],
          );
      } catch {
        busy = false;
      }
    }, 105);
    worker.postMessage({ type: "init", base: location.origin, face: true });
    return () => {
      stopped = true;
      clearInterval(timer);
      worker.terminate();
      detections.clear();
      paint();
    };
  }, [root, enabled]);
}
