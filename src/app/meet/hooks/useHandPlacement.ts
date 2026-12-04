import { useEffect, useRef, useState } from "react";
import { bound, type RoomPlacement } from "../lib/card-layout";

export function pinchRatio(points: { x: number; y: number }[]): number {
  const distance = (a: number, b: number) => Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
  return distance(4, 8) / Math.max(0.01, distance(0, 9));
}

export function useHandPlacement(
  enabled: boolean,
  stream: MediaStream | null,
  onGesture: (point: RoomPlacement, pinching: boolean, span?: number) => void,
) {
  const [status, setStatus] = useState("Hand control off");
  const [cursor, setCursor] = useState<(RoomPlacement & { pinching: boolean }) | null>(null);
  const [cursors, setCursors] = useState<(RoomPlacement & { pinching: boolean })[]>([]);
  const callback = useRef(onGesture);
  callback.current = onGesture;
  useEffect(() => {
    if (!enabled) {
      setStatus("Hand control off");
      setCursor(null);
      setCursors([]);
      return;
    }
    let disposed = false,
      worker: Worker | null = null,
      timer: ReturnType<typeof setTimeout> | null = null,
      busy = false,
      pinching: boolean[] = [];
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    function release() {
      callback.current({ x: 0, y: 0 }, false);
      pinching = [];
      setCursors([]);
      setCursor(null);
    }
    function stop() {
      if (timer) clearTimeout(timer);
      worker?.terminate();
      video.pause();
      video.srcObject = null;
    }
    async function start() {
      try {
        setStatus("Loading hand control…");
        if (!stream?.getVideoTracks().some((track) => track.readyState === "live" && track.enabled)) {
          setStatus("Turn your camera on to use finger controls.");
          release();
          return;
        }
        const source = stream;
        if (disposed) return;
        video.srcObject = source;
        await video.play();
        if (disposed) return;
        worker = new Worker(new URL("../lib/hand.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (e) => {
          if (disposed) return;
          if (e.data.type === "error") {
            setStatus("Hand control unavailable. " + e.data.message);
            release();
            stop();
            return;
          }
          if (e.data.type === "ready") {
            busy = false;
            setStatus("Point at your card, then pinch to grab.");
            schedule();
            return;
          }
          busy = false;
          if (document.hidden) {
            release();
            return;
          }
          const hands: { x: number; y: number }[][] = (e.data.hands ?? (e.data.points ? [e.data.points] : []))
            .filter((points: { x: number; y: number }[]) => points.length >= 21)
            .sort((a: { x: number }[], b: { x: number }[]) => a[8].x - b[8].x);
          if (!hands.length) {
            release();
            setStatus("Show your hand to the camera.");
            return;
          }
          const points = hands.map((hand, i) => {
            const ratio = pinchRatio(hand);
            const closed = pinching[i] ? ratio < 0.42 : ratio < 0.28;
            return { x: bound(1 - hand[8].x), y: bound(hand[8].y), pinching: closed };
          });
          pinching = points.map((point) => point.pinching);
          setCursors(points);
          const both = points.length === 2 && points.every((point) => point.pinching);
          const point = both
            ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
            : (points.find((point) => point.pinching) ?? points[0]);
          const closed = both || points.some((point) => point.pinching);
          const span = both ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : undefined;
          setCursor({ ...point, pinching: closed });
          callback.current(point, closed, span);
          setStatus(
            both
              ? "Two pinches · pull apart or bring together to resize"
              : closed
                ? "One pinch · move your hand to place the card"
                : "Point at your card, then pinch. Use two pinches to resize.",
          );
        };
        worker.onerror = () => {
          setStatus("Hand control could not start. Try again.");
          release();
          stop();
        };
        worker.postMessage({ type: "init", base: location.origin });
      } catch (error) {
        if (!disposed) {
          setStatus(error instanceof Error ? error.message : "Could not access the camera.");
          stop();
        }
      }
    }
    async function tick() {
      if (disposed) return;
      if (!busy && worker && video.readyState >= 2 && !document.hidden) {
        busy = true;
        try {
          const image = await createImageBitmap(video);
          if (disposed) {
            image.close();
            return;
          }
          worker.postMessage({ type: "frame", image, time: performance.now() }, [image]);
        } catch {
          busy = false;
        }
      }
      schedule();
    }
    function schedule() {
      if (timer) clearTimeout(timer);
      if (!disposed) timer = setTimeout(tick, 90);
    }
    const onVisibility = () => {
      if (document.hidden) release();
    };
    document.addEventListener("visibilitychange", onVisibility);
    void start();
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, [enabled, stream]);
  return { status, cursor, cursors };
}
