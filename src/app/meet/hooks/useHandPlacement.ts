import { useEffect, useRef, useState, type RefObject } from "react";
import { bound, type RoomPlacement } from "../lib/card-layout";
import { handSignals } from "../lib/hand-signals";
import { cameraProjection } from "../lib/camera-projection";

export function pinchRatio(points: RoomPlacement[]): number {
  const distance = (a: number, b: number) =>
    Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
  return distance(4, 8) / Math.max(0.01, distance(0, 9));
}
export type DrawingHand = {
  id: string;
  palm: RoomPlacement;
  index: RoomPlacement;
  grip: RoomPlacement;
  gripping: boolean;
  snap: boolean;
  fist: boolean;
  pinching: boolean;
  pose: "spread" | "gathered" | null;
};
type Hand = DrawingHand & { points: RoomPlacement[] };
type Landmark = RoomPlacement & { z?: number };

export function useHandPlacement(
  enabled: boolean,
  stream: MediaStream | null,
  root: RefObject<HTMLDivElement>,
  onGesture: (
    point: RoomPlacement,
    pinching: boolean,
    span?: number,
    hand?: DrawingHand,
    detected?: DrawingHand[],
  ) => void,
) {
  const [hands, setHands] = useState<Hand[]>([]);
  const callback = useRef(onGesture);
  callback.current = onGesture;
  useEffect(() => {
    setHands([]);
    if (!enabled || !stream?.getVideoTracks().length) return;
    let video: HTMLVideoElement | null = null;
    const worker = new Worker(
      new URL("../lib/hand.worker.ts", import.meta.url),
      { type: "module" },
    );
    let stopped = false,
      ready = false,
      busy = false,
      priorTime = -1,
      holdUntil = 0;
    const tracked = new Map<string, Hand>();
    function release() {
      if (!tracked.size) return;
      tracked.clear();
      setHands([]);
      callback.current({ x: 0, y: 0 }, false);
    }
    worker.onmessage = ({ data }) => {
      if (stopped) return;
      busy = false;
      if (data.type === "ready") {
        ready = true;
        return;
      }
      if (data.type === "error") {
        ready = false;
        release();
        return;
      }
      if (document.hidden || !video?.videoWidth) return;
      const area = root.current?.getBoundingClientRect();
      if (!area?.width || !area.height) return;
      const stage = root.current?.parentElement;
      const self = stage?.querySelector<HTMLVideoElement>(
        '.native-lead video[data-camera="self"], .native-grid[data-count="1"] video[data-camera="self"]',
      );
      const project = self ? cameraProjection(self) : null;
      const now = performance.now();
      const next = new Map<string, Hand>();
      for (const [index, raw] of (data.hands as Landmark[][]).entries()) {
        if (raw.length < 21) continue;
        const id: string = data.labels?.[index] || String(index);
        const previous = tracked.get(id);
        const aspect = video.videoWidth / video.videoHeight;
        const signals = handSignals(
          raw.map((p) => ({ x: p.x * aspect, y: p.y })),
        );
        const fist = signals.closedPalm || (previous?.fist && signals.relaxedFist) || false;
        const points = raw.map((p, i) => {
          const projected = project?.(p) ?? {
            x: area.left + (1 - p.x) * area.width,
            y: area.top + p.y * area.height,
          };
          const x = (projected.x - area.left) / area.width,
            y = (projected.y - area.top) / area.height;
          const old = previous?.points[i];
          return old
            ? { x: old.x * 0.28 + x * 0.72, y: old.y * 0.28 + y * 0.72 }
            : { x, y };
        });
        next.set(id, {
          id,
          points,
          index: points[8],
          palm: points[9],
          grip: {
            x: (points[4].x + points[8].x) / 2,
            y: (points[4].y + points[8].y) / 2,
          },
          gripping: signals.indexContact < 0.61,
          snap:
            !fist &&
            signals.middleContact < (previous?.snap ? 0.49 : 0.28) &&
            signals.indexContact > 0.47,
          fist,
          pose: signals.spread ? "spread" : signals.gathered && !fist ? "gathered" : null,
          pinching: signals.indexContact < (previous?.pinching ? 0.47 : 0.34),
        });
      }
      if (!next.size) {
        if (now >= holdUntil) release();
        return;
      }
      if (now < holdUntil)
        for (const [id, hand] of tracked) {
          if ((hand.pinching || hand.fist) && !next.has(id)) next.set(id, hand);
        }
      if (next.size === (data.hands as Landmark[][]).length)
        holdUntil = now + 230;
      tracked.clear();
      for (const [id, hand] of next) tracked.set(id, hand);
      const visible = [...next.values()];
      setHands(visible);
      const closed = visible
        .filter((hand) => (hand.pinching || hand.fist) && !hand.snap)
        .map((hand) => ({
          x: hand.fist
            ? hand.points[9].x
            : (hand.points[4].x + hand.points[8].x) / 2,
          y: hand.fist
            ? hand.points[9].y
            : (hand.points[4].y + hand.points[8].y) / 2,
        }));
      const [first, second] = closed;
      const point = second
        ? { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
        : (first ?? visible[0].points[8]);
      callback.current(
        { x: bound(point.x), y: bound(point.y) },
        !!first,
        second ? Math.hypot(first.x - second.x, first.y - second.y) : undefined,
        visible.find((hand) => hand.snap) ??
          visible.find((hand) => hand.pinching || hand.fist) ??
          visible[0],
        visible,
      );
    };
    const timer = window.setInterval(async () => {
      if (!ready || busy || document.hidden) return;
      const source =
        root.current?.parentElement?.querySelector<HTMLVideoElement>(
          'video[data-camera="self"]',
        ) ?? null;
      if (source !== video) {
        video = source;
        priorTime = -1;
        release();
      }
      if (!source || source.readyState < 2 || priorTime === source.currentTime)
        return;
      priorTime = source.currentTime;
      busy = true;
      try {
        const frame = await createImageBitmap(source, {
          resizeWidth: 480,
          resizeHeight: Math.max(
            1,
            Math.round((source.videoHeight * 480) / source.videoWidth),
          ),
        });
        if (stopped) frame.close();
        else
          worker.postMessage(
            { type: "frame", image: frame, time: performance.now() },
            [frame],
          );
      } catch {
        busy = false;
      }
    }, 46);
    document.addEventListener("visibilitychange", release);
    worker.postMessage({ type: "init", base: location.origin });
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", release);
      worker.terminate();
    };
  }, [enabled, stream, root]);
  return hands;
}
