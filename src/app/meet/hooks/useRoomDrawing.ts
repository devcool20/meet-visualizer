import { useRef, useState, type RefObject } from "react";
import type { MeetingSketch } from "@stash/meeting-spec";
import {
  blockOutline,
  ellipseOutline,
  prepareOutline,
  type SketchPoint,
} from "../../landing/sketch-outline";
import { bound, type RoomPlacement } from "../lib/card-layout";
import {
  frontRotation,
  rollFigure,
  surfacePoint,
  turnFigure,
  twistFigure,
  type FigureRotation,
} from "../lib/figure-rotation";
import type { DrawingHand } from "./useHandPlacement";

export const defaultSketchPlacement = { x: 0.04, y: 0.14 };
type Mode = "idle" | "drawing" | "solid";
type Grip = {
  id: string;
  hands: string[];
  point: ReturnType<typeof surfacePoint>;
  angle?: number;
};

export function useRoomDrawing(
  root: RefObject<HTMLDivElement>,
  publish: (shape: MeetingSketch | null) => boolean,
) {
  const [mode, setMode] = useState<Mode>("idle");
  const [strokes, setStrokes] = useState<RoomPlacement[][]>([]);
  const [shape, setShape] = useState<MeetingSketch | null>(null);
  const [inking, setInking] = useState(false);
  const [tip, setTip] = useState<RoomPlacement | null>(null);
  const [hint, setHint] = useState("");
  const [rotation, setRotation] = useState<FigureRotation>(frontRotation);
  const [gripped, setGripped] = useState(false);
  const current = useRef<MeetingSketch | null>(null),
    pose = useRef(frontRotation);
  const trace = useRef<RoomPlacement[][]>([]);
  const pen = useRef<{ id: string; index: number } | null>(null);
  const pointing = useRef<string | null>(null);
  const bentFrames = useRef(0);
  const moveGrip = useRef<{ id: string; start: RoomPlacement; origin: RoomPlacement } | null>(null);
  const [carrying, setCarrying] = useState(false);
  const [trashReady, setTrashReady] = useState(false);
  const inTrash = useRef(false);
  const position = useRef(defaultSketchPlacement);
  const [placement, setPlacement] = useState(defaultSketchPlacement);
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
    lift();
    moveGrip.current = null;
    inTrash.current = false;
    position.current = defaultSketchPlacement;
    setPlacement(defaultSketchPlacement);
    setCarrying(false);
    setTrashReady(false);
    spin.current = null;
    setGripped(false);
    if (current.current) publish(null);
    current.current = null;
    setStrokes([]);
    setShape(null);
    setTip(null);
    setHint("");
    setMode("idle");
  }
  function start() {
    clear();
    setMode("drawing");
  }
  function lift() {
    pen.current = null;
    pointing.current = null;
    bentFrames.current = 0;
    setInking(false);
    setTip(null);
  }
  function add(p: RoomPlacement, id = "pointer") {
    const area = root.current;
    if (!area || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
      lift();
      return;
    }
    let i = pen.current?.index;
    const last = i === undefined ? undefined : trace.current[i].at(-1);
    const distance = last ? Math.hypot(
      (p.x - last.x) * area.clientWidth, (p.y - last.y) * area.clientHeight,
    ) : 0;
    if (i === undefined || pen.current?.id !== id || (id !== "pointer" && distance > 68)) {
      if (trace.current.length >= 40) return;
      i = trace.current.length;
      trace.current.push([p]);
      pen.current = { id, index: i };
    } else {
      if (distance < 1.25) return;
      if (last && id !== "pointer") {
        const follow = Math.min(0.86, 0.43 + distance / 85);
        p = { x: last.x + (p.x - last.x) * follow, y: last.y + (p.y - last.y) * follow };
      }
      const stroke = trace.current[i];
      trace.current[i] = [...(stroke.length < 360 ? stroke : stroke.filter((_, n) => n % 2 === 0)), p];
    }
    setTip(p);
    setInking(true);
    setStrokes([...trace.current]);
  }
  function makeSolid(points: SketchPoint[], depth = 0.36) {
    setMode("solid");
    setTip(null);
    orient(frontRotation);
    const sent = announce({ points, depth, rotation: frontRotation, placement: position.current });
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
  function finish() {
    const area = root.current;
    if (!area) return;
    lift();
    const all = trace.current.flat();
    if (!all.length) {
      setMode("idle");
      setHint("Draw something first.");
      return;
    }
    const xs = all.map(point => point.x * area.clientWidth);
    const ys = all.map(point => point.y * area.clientHeight);
    const x = Math.min(...xs), y = Math.min(...ys);
    const width = Math.max(...xs) - x, height = Math.max(...ys) - y;
    // Anchor the new object near the center of the original drawing.
    const viewportWidth = Math.min(365, area.clientWidth * 0.64);
    const viewportHeight = Math.min(280, area.clientHeight * 0.67);
    position.current = {
      x: bound((x + width / 2 - viewportWidth / 2) / Math.max(1, area.clientWidth - viewportWidth)),
      y: bound((y + height / 2 - viewportHeight / 2) / Math.max(1, area.clientHeight - viewportHeight)),
    };
    setPlacement(position.current);
    const scale = 154 / Math.max(1, width, height);
    const contours = trace.current.map(stroke => {
      const stride = Math.max(1, Math.ceil((stroke.length - 1) / 119));
      return stroke.filter((_, i) => i % stride === 0 || i === stroke.length - 1).map(
        (p): SketchPoint => [
          Math.round((120 + (p.x * area.clientWidth - x - width / 2) * scale) * 10) / 10,
          Math.round((120 + (p.y * area.clientHeight - y - height / 2) * scale) * 10) / 10,
        ],
      );
    });
    if (contours.length === 1 && width > 12 && height > 12) {
      const [outline] = contours;
      if (Math.hypot(outline[0][0] - outline.at(-1)![0], outline[0][1] - outline.at(-1)![1]) < 14) {
        try { makeSolid(prepareOutline(outline).points); return; } catch { /* Draw intersecting paths as ink. */ }
      }
    }
    setMode("solid");
    orient(frontRotation);
    const legacy = contours.flat().slice(0, 120);
    while (legacy.length < 3) legacy.push(legacy[0]);
    const sent = announce({ points: legacy, strokes: contours, closed: false, depth: 0.36,
      rotation: frontRotation, placement: position.current });
    setHint(sent ? "Pinch to rotate or use a fist to move." : "Reconnect, then share the sketch.");
  }
  function drag(point: RoomPlacement, phase: "start" | "move" | "release" | "cancel", id = "pointer") {
    if (phase === "start") {
      moveGrip.current = { id, start: point, origin: position.current };
      setCarrying(true);
      return;
    }
    const grip = moveGrip.current;
    if (!grip || grip.id !== id) return;
    if (phase === "release" || phase === "cancel") {
      moveGrip.current = null;
      setCarrying(false);
      const remove = phase === "release" && inTrash.current;
      inTrash.current = false;
      setTrashReady(false);
      if (remove) clear();
      else if (current.current) announce({ ...current.current, placement: position.current });
      return;
    }
    const stage = root.current?.getBoundingClientRect();
    const solid = root.current?.querySelector(".own-meeting-solid")?.getBoundingClientRect();
    if (!stage || !solid) return;
    const x = stage.left + point.x * stage.width, y = stage.top + point.y * stage.height;
    const trash = root.current?.querySelector(".sketch-trash")?.getBoundingClientRect();
    inTrash.current = !!trash && x >= trash.left - 18 && x <= trash.right + 18 &&
      y >= trash.top - 18 && y <= trash.bottom + 18;
    setTrashReady(inTrash.current);
    position.current = {
      x: bound(grip.origin.x + (point.x - grip.start.x) * stage.width / Math.max(1, stage.width - solid.width)),
      y: bound(grip.origin.y + (point.y - grip.start.y) * stage.height / Math.max(1, stage.height - solid.height)),
    };
    setPlacement(position.current);
  }
  function hand(input?: DrawingHand, detected: DrawingHand[] = [], fingerEnabled = false) {
    if (mode === "drawing") {
      const finger = detected.find(hand => hand.id === pointing.current) ?? input;
      if (!fingerEnabled || !finger) {
        lift();
        return true;
      }
      if (pointing.current !== finger.id) lift();
      pointing.current = finger.id;
      const tip = finger.index;
      if (tip.x < -0.02 || tip.x > 1.02 || tip.y < -0.02 || tip.y > 1.02) {
        lift();
        return true;
      }
      const point = { x: bound(tip.x), y: bound(tip.y) };
      const active = pen.current?.id === finger.id;
      if (finger.penExtension < (active ? 0.76 : 0.84)) {
        if (!active || ++bentFrames.current >= 2) {
          pen.current = null;
          setInking(false);
        }
        setTip(point);
      } else {
        bentFrames.current = 0;
        add(point, finger.id);
      }
      return true;
    }
    const grip = moveGrip.current;
    if (grip) {
      if (grip.id === "pointer") return true;
      const hand = detected.find(candidate => candidate.id === grip.id);
      drag(hand?.palm ?? grip.start, !hand ? "cancel" : hand.open ? "release" : "move", grip.id);
      return true;
    }
    if (!input) {
      endGrip();
      return false;
    }
    const area = root.current?.getBoundingClientRect();
    const solid = root.current
      ?.querySelector(".own-meeting-solid")
      ?.getBoundingClientRect();
    if (mode !== "solid" || !area || !solid) {
      endGrip();
      return false;
    }
    if (!spin.current && input.fist) {
      const x = area.left + input.palm.x * area.width, y = area.top + input.palm.y * area.height;
      if (x >= solid.left - 20 && x <= solid.right + 20 &&
          y >= solid.top - 20 && y <= solid.bottom + 20) {
        drag(input.palm, "start", input.id);
        return true;
      }
    }
    const hands = detected
      .filter(
        (h) =>
          !h.snap &&
          !h.fist &&
          (h.pinching ||
            (spin.current?.hands.includes(h.id) && h.gripping)),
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
    spin.current = { id, hands: second ? [first.id, second.id] : [first.id], point, angle };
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
    strokes, lift, placement, carrying, trashReady, drag, inking,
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
