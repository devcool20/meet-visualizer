import { useRef, useState, type RefObject } from "react";
import type { MeetingSketch } from "@stash/meeting-spec";
import {
  blockOutline,
  ellipseOutline,
  prepareOutline,
  type SketchPoint,
} from "../../landing/sketch-outline";
import type { RoomPlacement } from "../lib/card-layout";
import {
  frontRotation,
  rollFigure,
  surfacePoint,
  turnFigure,
  twistFigure,
  type FigureRotation,
} from "../lib/figure-rotation";
import type { DrawingHand } from "./useHandPlacement";

type Mode = "idle" | "drawing" | "solid";
type Grip = {
  id: string;
  point: ReturnType<typeof surfacePoint>;
  angle?: number;
};

export function useRoomDrawing(
  root: RefObject<HTMLDivElement>,
  publish: (shape: MeetingSketch | null) => boolean,
) {
  const [mode, setMode] = useState<Mode>("idle");
  const [path, setPath] = useState<RoomPlacement[]>([]);
  const [shape, setShape] = useState<MeetingSketch | null>(null);
  const [tip, setTip] = useState<RoomPlacement | null>(null);
  const [hint, setHint] = useState("");
  const [rotation, setRotation] = useState<FigureRotation>(frontRotation);
  const [gripped, setGripped] = useState(false);
  const current = useRef<MeetingSketch | null>(null),
    pose = useRef(frontRotation);
  const trace = useRef<RoomPlacement[]>([]);
  const contact = useRef<{ id: string; at: number } | null>(null);
  const handId = useRef<string | null>(null);
  const snapHand = useRef<string | null>(null);
  const snapAt = useRef(-1000),
    closeSince = useRef(0);
  const spin = useRef<Grip | null>(null);
  function announce(next: MeetingSketch) {
    current.current = next;
    setShape(next);
    return publish(next);
  }
  function orient(next: FigureRotation, settled = false) {
    pose.current = next;
    setRotation(next);
    if (settled && current.current)
      announce({ ...current.current, rotation: next });
  }
  function endGrip() {
    if (!spin.current) return;
    spin.current = null;
    setGripped(false);
    orient(pose.current, true);
  }
  function clear() {
    trace.current = [];
    closeSince.current = 0;
    spin.current = null;
    setGripped(false);
    if (current.current) publish(null);
    current.current = null;
    setPath([]);
    setShape(null);
    setTip(null);
    setHint("");
    setMode("idle");
  }
  function start() {
    clear();
    handId.current = null;
    snapHand.current = null;
    setMode("drawing");
  }
  function add(p: RoomPlacement) {
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
      setTip(null);
      return;
    }
    setTip(p);
    const last = trace.current.at(-1),
      area = root.current;
    if (
      last &&
      area &&
      Math.hypot(
        (last.x - p.x) * area.clientWidth,
        (last.y - p.y) * area.clientHeight,
      ) < 2
    )
      return;
    const previous =
      trace.current.length >= 1000
        ? trace.current.filter((_, i) => i % 2 === 0)
        : trace.current;
    trace.current = [...previous, p];
    setPath(trace.current);
  }
  function makeSolid(points: SketchPoint[], depth = 0.36) {
    setMode("solid");
    setTip(null);
    orient(frontRotation);
    const sent = announce({ points, depth, rotation: frontRotation });
    setHint(
      sent
        ? "Pinch to turn. Use both hands to twist."
        : "Reconnect, then share the sketch.",
    );
  }
  function starter(preset: "box" | "round") {
    clear();
    makeSolid(
      preset === "box" ? blockOutline : ellipseOutline(),
      preset === "box" ? 0.62 : 0.25,
    );
  }
  function finish(forceClose = false) {
    const rect = root.current?.getBoundingClientRect();
    if (!rect) return;
    setTip(null);
    const points = trace.current.map(
      ({ x, y }): SketchPoint => [x * rect.width, y * rect.height],
    );
    if (points.length < 3) {
      trace.current = [];
      setPath([]);
      setMode("idle");
      setHint("Nothing to share. Choose Draw to try again.");
      return;
    }
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      w = Math.max(...xs) - x,
      h = Math.max(...ys) - y;
    const scale = 152 / Math.max(1, w, h);
    const centered = points.map(
      ([px, py]): SketchPoint => [
        120 + (px - x - w / 2) * scale,
        120 + (py - y - h / 2) * scale,
      ],
    );
    try {
      if (Math.min(w, h) < 13)
        throw new Error("Give the outline a little more width and height.");
      if (forceClose) centered.push(centered[0]);
      makeSolid(prepareOutline(centered).points);
    } catch (error) {
      if (!forceClose) {
        const gap = Math.ceil(centered.length / 255);
        const sent = announce({
          points: centered.filter(
            (_, i) => i % gap === 0 || i === centered.length - 1,
          ),
          closed: false,
        });
        setHint(
          sent
            ? "Shared as ink. Make 3D to close the outline."
            : "Reconnect, then share the sketch.",
        );
        setMode("idle");
      } else {
        setHint(
          error instanceof Error
            ? error.message
            : "Try a loop with more space inside.",
        );
      }
    }
  }
  function hand(input?: DrawingHand, detected: DrawingHand[] = [], fingerEnabled = false) {
    if (!input) {
      contact.current = null;
      endGrip();
      setTip(null);
      return mode === "drawing";
    }
    const now = performance.now();
    if (!fingerEnabled) {
      contact.current = null;
      snapHand.current = null;
    }
    if (fingerEnabled && input.snap && !spin.current) {
      contact.current ??= { id: input.id, at: now };
      return true;
    }
    const lastContact = contact.current;
    contact.current = null;
    if (
      fingerEnabled && lastContact?.id === input.id &&
      now - lastContact.at < 650 &&
      now - snapAt.current > 550
    ) {
      snapAt.current = now;
      if (mode === "drawing") finish();
      else {
        start();
        handId.current = input.id;
        snapHand.current = input.id;
      }
      return true;
    }
    const area = root.current?.getBoundingClientRect();
    if (mode === "drawing") {
      if (!fingerEnabled) return false;
      handId.current ??= input.id;
      const pen = detected.find((h) => h.id === handId.current) ?? input;
      if (
        area &&
        pen.id === handId.current &&
        !pen.snap &&
        !pen.fist &&
        (pen.pinching || handId.current === snapHand.current) &&
        now - snapAt.current > 100
      ) {
        add(pen.index);
        const points = trace.current,
          first = points[0];
        const distance = (p: RoomPlacement) =>
          Math.hypot(
            (p.x - first.x) * area.width,
            (p.y - first.y) * area.height,
          );
        const near =
          points.length >= 10 &&
          distance(pen.index) < 16 &&
          points.some((p) => distance(p) > 32);
        if (!near) closeSince.current = 0;
        else {
          closeSince.current ||= now;
          if (now - closeSince.current > 340) finish();
        }
      }
      return true;
    }
    const solid = root.current
      ?.querySelector(".own-meeting-solid")
      ?.getBoundingClientRect();
    if (mode !== "solid" || !area || !solid) {
      endGrip();
      return false;
    }
    const hands = detected
      .filter(
        (h) =>
          !h.snap &&
          !h.fist &&
          (h.pinching ||
            (spin.current?.id.split(":").includes(h.id) && h.gripping)),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const [a, other] = hands;
    const first =
      a ?? (!input.snap && !input.fist && input.pinching ? input : undefined);
    if (!first) {
      endGrip();
      return false;
    }
    const second =
      other &&
      Math.hypot(
        (other.grip.x - first.grip.x) * area.width,
        (other.grip.y - first.grip.y) * area.height,
      ) > 24
        ? other
        : undefined;
    const id = second ? first.id + ":" + second.id : first.id;
    const x =
      area.x +
      (second ? (first.grip.x + second.grip.x) / 2 : first.grip.x) * area.width;
    const y =
      area.y +
      (second ? (first.grip.y + second.grip.y) / 2 : first.grip.y) *
        area.height;
    if (
      !spin.current &&
      (x < solid.left - 28 ||
        x > solid.right + 28 ||
        y < solid.top - 28 ||
        y > solid.bottom + 28)
    )
      return false;
    const point = surfacePoint(
      x - solid.x - solid.width / 2,
      y - solid.y - solid.height / 2,
      Math.max(48, Math.min(solid.width, solid.height) * 0.42),
    );
    const angle = second
      ? Math.atan2(
          (second.grip.y - first.grip.y) * area.height,
          (second.grip.x - first.grip.x) * area.width,
        )
      : undefined;
    const previous = spin.current;
    spin.current = { id, point, angle };
    if (!previous) setGripped(true);
    if (previous?.id === id) {
      let next = rollFigure(pose.current, previous.point, point);
      if (previous.angle !== undefined && angle !== undefined) {
        const change = angle - previous.angle;
        next = twistFigure(
          next,
          Math.atan2(Math.sin(change), Math.cos(change)),
        );
      }
      orient(next);
    }
    return true;
  }
  function changeDepth(depth: number) {
    if (!current.current) return;
    const next = { ...current.current, depth };
    current.current = next;
    setShape(next);
  }
  return {
    mode,
    path,
    shape,
    tip,
    hint,
    rotation,
    gripped,
    hand,
    start,
    finish,
    add,
    clear,
    starter,
    orient,
    changeDepth,
    turn: () =>
      orient(
        turnFigure(pose.current, [
          0,
          Math.sin(Math.PI / 8),
          0,
          Math.cos(Math.PI / 8),
        ]),
        true,
      ),
    share: () => {
      if (current.current && publish(current.current))
        setHint("Shared with the room.");
    },
  };
}
