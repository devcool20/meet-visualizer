import { useRef, useState, type RefObject } from "react";
import type { MeetingSketch } from "@stash/meeting-spec";
import { prepareOutline } from "../../landing/sketch-outline";
import type { RoomPlacement } from "../lib/card-layout";
import type { DrawingHand } from "./useHandPlacement";

type Mode = "idle" | "drawing" | "solid";
export function useRoomDrawing(
  root: RefObject<HTMLDivElement>,
  publish: (shape: MeetingSketch | null) => boolean,
) {
  const [mode, setMode] = useState<Mode>("idle");
  const [path, setPath] = useState<RoomPlacement[]>([]);
  const [shape, setShape] = useState<MeetingSketch | null>(null);
  const [tip, setTip] = useState<RoomPlacement | null>(null);
  const [hint, setHint] = useState("");
  const [rotation, setRotation] = useState({ x: 0, y: 0 });
  const trace = useRef<RoomPlacement[]>([]);
  const contact = useRef<{ id: string; at: number } | null>(null);
  const handId = useRef<string | null>(null);
  const snapAt = useRef(-1000);
  const spin = useRef<RoomPlacement | null>(null);
  function start() {
    trace.current = [];
    handId.current = null;
    setPath([]);
    setTip(null);
    setHint("");
    setMode("drawing");
  }
  function add(p: RoomPlacement) {
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
      setTip(null);
      return;
    }
    setTip(p);
    const last = trace.current.at(-1);
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < 0.004) return;
    const previous =
      trace.current.length >= 1000
        ? trace.current.filter((_, i) => i % 2 === 0)
        : trace.current;
    trace.current = [...previous, p];
    setPath(trace.current);
  }
  function finish(forceClose = false) {
    const rect = root.current?.getBoundingClientRect();
    if (!rect) return;
    setTip(null);
    const unit = 240 / Math.max(rect.width, rect.height);
    const points = trace.current.map(({ x, y }): [number, number] => [
      x * rect.width * unit,
      y * rect.height * unit,
    ]);
    try {
      if (forceClose && points.length >= 3) points.push(points[0]);
      const ready = prepareOutline(points);
      const sketch = { points: ready.points };
      setShape(sketch);
      setRotation({ x: 0, y: 0 });
      if (publish(sketch)) setHint("Shared with the room.");
      else setHint("Connection interrupted. Share again when connected.");
      setMode("solid");
    } catch (error) {
      if (!forceClose && points.length >= 3) {
        const gap = Math.ceil(points.length / 255);
        const sketch = {
          points: points.filter(
            (_, i) => i % gap === 0 || i === points.length - 1,
          ),
          closed: false,
        };
        setShape(sketch);
        if (publish(sketch))
          setHint("Drawing shared. Close into 3D to add the final edge.");
        else setHint("Connection interrupted. Share again when connected.");
      } else
        setHint(
          error instanceof Error
            ? error.message
            : "This outline could not be converted.",
        );
      setMode("idle");
    }
  }
  function hand(input?: DrawingHand) {
    if (!input) {
      contact.current = null;
      spin.current = null;
      setTip(null);
      return mode === "drawing";
    }
    const now = performance.now();
    if (input.snap) {
      contact.current ??= { id: input.id, at: now };
      return true;
    }
    const previousContact = contact.current;
    contact.current = null;
    if (
      previousContact?.id === input.id &&
      now - previousContact.at < 650 &&
      now - snapAt.current > 550
    ) {
      snapAt.current = now;
      if (mode === "drawing") finish();
      else {
        start();
        handId.current = input.id;
      }
      return true;
    }
    if (mode === "drawing") {
      handId.current ??= input.id;
      if (
        handId.current === input.id &&
        !input.snap &&
        !input.fist &&
        now - snapAt.current > 100
      )
        add(input.index);
      return true;
    }
    const solid = root.current
      ?.querySelector(".own-meeting-solid")
      ?.getBoundingClientRect();
    const room = root.current?.getBoundingClientRect();
    const x = (room?.left ?? 0) + input.index.x * (room?.width ?? 0),
      y = (room?.top ?? 0) + input.index.y * (room?.height ?? 0);
    if (
      mode === "solid" &&
      solid &&
      input.pinching &&
      (spin.current ||
        (x >= solid.left &&
          x <= solid.right &&
          y >= solid.top &&
          y <= solid.bottom))
    ) {
      const previous = spin.current;
      spin.current = input.index;
      if (previous)
        setRotation((r) => ({
          x: r.x + (input.index.y - previous.y) * 9,
          y: r.y + (input.index.x - previous.x) * 9,
        }));
      return true;
    }
    spin.current = null;
    return false;
  }
  function clear() {
    if (shape) publish(null);
    trace.current = [];
    setPath([]);
    setShape(null);
    setTip(null);
    setHint("");
    setMode("idle");
  }
  return {
    mode,
    path,
    shape,
    tip,
    hint,
    rotation,
    hand,
    start,
    finish,
    add,
    clear,
    turn: () => setRotation((r) => ({ ...r, y: r.y + Math.PI / 4 })),
    share: () => {
      if (shape && publish(shape)) setHint("Shared with the room.");
    },
  };
}
