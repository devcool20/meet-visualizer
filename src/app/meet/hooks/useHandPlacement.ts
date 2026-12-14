import { useEffect, useRef, type RefObject } from "react";
import { bound, type RoomPlacement } from "../lib/card-layout";
import { handSignals, indexExtension } from "../lib/hand-signals";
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
  open: boolean;
  penExtension: number;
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
  const callback = useRef(onGesture);
  callback.current = onGesture;
  useEffect(() => {
    if (!enabled || !stream?.getVideoTracks().length) return;
    let video: HTMLVideoElement | null = null;
    // A focused peer or screen share can unmount the local tile entirely.
    let fallback: HTMLVideoElement | undefined;
    function cameraFeed() {
      if (!fallback) {
        fallback = document.createElement("video");
        fallback.muted = true;
        fallback.playsInline = true;
        fallback.srcObject = stream;
        void fallback.play().catch(() => {});
      }
      return fallback;
    }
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
        '.native-lead video[data-camera="self"], .native-grid video[data-camera="self"]',
      );
      const project = self ? cameraProjection(self) : null;
      const now = performance.now();
      const next = new Map<string, Hand>();
      const available = new Set(tracked.keys());
      for (const [index, raw] of (data.hands as Landmark[][]).entries()) {
        if (raw.length < 21) continue;
        const label: string = data.labels?.[index] || String(index);
        const projectedWrist = project?.(raw[0]);
        const wrist = projectedWrist
          ? { x: (projectedWrist.x - area.left) / area.width, y: (projectedWrist.y - area.top) / area.height }
          : { x: 1 - raw[0].x, y: raw[0].y };
        let id: string | undefined;
        let nearest = data.hands.length === 1 && tracked.size === 1 ? 0.44 : 0.26;
        for (const key of available) {
          const last = tracked.get(key)!.points[0];
          const cost = Math.hypot(wrist.x - last.x, wrist.y - last.y) - (key === label ? 0.045 : 0);
          if (cost < nearest) {
            id = key;
            nearest = cost;
          }
        }
        id ??= next.has(label) || tracked.has(label) ? label + ":" + index : label;
        available.delete(id);
        const previous = tracked.get(id);
        const aspect = video.videoWidth / video.videoHeight;
        const signals = handSignals(raw.map((p) => ({ x: p.x * aspect, y: p.y })));
        const corrected = data.world?.[index];
        const world = corrected?.length === 21 ? handSignals(corrected) : null;
        const gesture = data.gestures?.[index];
        const modelOpen = gesture?.categoryName === "Open_Palm" && gesture.score >= 0.65;
        const modelFist = gesture?.categoryName === "Closed_Fist" && gesture.score >= (previous?.fist ? 0.43 : 0.58);
        const fist = !modelOpen && (modelFist || world?.closedPalm || signals.closedPalm ||
          (!!previous?.fist && (world?.relaxedFist || signals.relaxedFist)));
        const projectedPoints = raw.map(p => {
          const projected = project?.(p) ?? {
            x: area.left + (1 - p.x) * area.width,
            y: area.top + p.y * area.height,
          };
          return {
            x: (projected.x - area.left) / area.width,
            y: (projected.y - area.top) / area.height,
          };
        });
        const points = projectedPoints.map(({ x, y }, i) => {
          const old = previous?.points[i];
          return old
            ? { x: old.x * 0.16 + x * 0.84, y: old.y * 0.16 + y * 0.84 }
            : { x, y };
        });
        next.set(id, {
          id,
          points,
          index: projectedPoints[8],
          palm: {
            x: (points[5].x + points[9].x * 2 + points[13].x) / 4,
            y: (points[5].y + points[9].y * 2 + points[13].y) / 4,
          },
          grip: {
            x: (points[4].x + points[8].x) / 2,
            y: (points[4].y + points[8].y) / 2,
          },
          gripping: signals.indexContact < 0.61,
          snap:
            !fist &&
            signals.middleContact < (previous?.snap ? 0.49 : 0.28) &&
            signals.indexContact > 0.47,
          fist: !!fist,
          open: !fist && (modelOpen || (signals.open && signals.indexContact > .5)),
          penExtension: (corrected?.length === 21 ? indexExtension(corrected) : null) ??
            indexExtension(raw.map(p => ({ x: p.x * aspect, y: p.y, z: (p.z ?? 0) * aspect }))) ?? 0,
          pose: modelOpen || signals.spread ? "spread" : signals.gathered && !fist ? "gathered" : null,
          pinching: signals.indexContact < (previous?.pinching ? 0.53 : 0.39),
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
        holdUntil = now + 330;
      tracked.clear();
      for (const [id, hand] of next) tracked.set(id, hand);
      const visible = [...next.values()];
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
        visible.find((hand) => hand.pinching || hand.fist) ??
          visible.find((hand) => hand.snap) ??
          visible[0],
        visible,
      );
    };
    const timer = window.setInterval(async () => {
      if (!ready || busy || document.hidden) return;
      const tile =
        root.current?.parentElement?.querySelector<HTMLVideoElement>(
          'video[data-camera="self"]',
        ) ?? null;
      const source = tile && !tile.paused && tile.readyState >= 2 ? tile : cameraFeed();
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
        const width = Math.min(source.videoWidth, 640);
        const frame = await createImageBitmap(source, {
          resizeWidth: width,
          resizeHeight: Math.max(
            1,
            Math.round((source.videoHeight * width) / source.videoWidth),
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
    }, 32);
    document.addEventListener("visibilitychange", release);
    worker.postMessage({ type: "init", base: location.origin });
    return () => {
      stopped = true;
      release();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", release);
      if (fallback) { fallback.pause(); fallback.srcObject = null; }
      worker.terminate();
    };
  }, [enabled, stream, root]);
}
