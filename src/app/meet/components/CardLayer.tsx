import { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import { Move, Pencil, RotateCw, Trash2 } from "lucide-react";
import type { MeetingSketch } from "@stash/meeting-spec";
import { frontRotation } from "../lib/figure-rotation";
import { defaultSketchPlacement, useRoomDrawing } from "../hooks/useRoomDrawing";
import type { CardSpec } from "@stash/card-spec";
import { useFaceClearance } from "../hooks/useFaceClearance";
import { MovableRoomCard } from "./RoomCard";
import {
  baseCardWidth,
  bound,
  resizeFromSpan,
  type CardUpdate,
  type RoomPlacement,
} from "../lib/card-layout";
import { useHandPlacement } from "../hooks/useHandPlacement";

const MeetingSolid = lazy(() => import("./MeetingSolid"));

const BoardStroke = memo(function BoardStroke({ stroke }: { stroke: RoomPlacement[] }) {
  const [first, ...rest] = stroke.map(p => [p.x * 1000, p.y * 1000]);
  const curve = rest.map(([x, y], i) => {
    const next = rest[i + 1];
    return next ? `Q ${x} ${y} ${(x + next[0]) / 2} ${(y + next[1]) / 2}` : `L ${x} ${y}`;
  }).join(" ");
  return <path d={`M ${first.join(" ")} ${curve || "l .01 0"}`} vectorEffect="non-scaling-stroke" />;
});

export interface StageCard {
  card: CardSpec;
  ownerId: string;
  ownerName: string;
  prompt?: string;
  isSelf: boolean;
}
type Gesture =
  | {
      mode: "move";
      start: RoomPlacement;
      origin: RoomPlacement;
      startedAt: number;
      handId?: string;
      moved: boolean;
      stationaryPresentation?: "expanded" | "minimized";
    }
  | { mode: "resize"; span: number; scale: number };
export function CardLayer({
  cards,
  camera,
  onUpdate,
  handsEnabled,
  publishSketch,
  onDismiss,
  sharedSketch,
  seatId,
}: {
  cards: StageCard[];
  camera: MediaStream | null;
  onUpdate: (patch: CardUpdate) => void;
  handsEnabled: boolean;
  onDismiss?: () => void;
  publishSketch: (sketch: MeetingSketch | null) => boolean;
  sharedSketch?: MeetingSketch;
  seatId: string | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const drawing = useRoomDrawing(root, publishSketch);
  const pen = useRef<number | null>(null);
  const [fingerEnabled, setFingerEnabled] = useState(true);
  const [held, setHeld] = useState(false);
  const [removing, setRemoving] = useState(false);
  const removeArmed = useRef(false);
  const resizePose = useRef<{ id: string; pose: "spread" | "gathered"; since: number; lastSeen: number; point: RoomPlacement } | null>(null);
  const resizeQuietUntil = useRef(0);
  const activeShape = useRef(drawing.shape);
  activeShape.current = drawing.shape;
  const sendShape = useRef(publishSketch);
  sendShape.current = publishSketch;
  useEffect(() => {
    if (seatId && activeShape.current) sendShape.current(activeShape.current);
  }, [seatId]);
  const [draft, setDraft] = useState<CardUpdate | null>(null);
  const gesture = useRef<Gesture | null>(null),
    draftRef = useRef<CardUpdate | null>(null),
    rawScale = useRef(1),
    lastSend = useRef(0);
  const own = cards.find((card) => card.isSelf);
  const previousCard = useRef(own?.card.id),
    waitForRelease = useRef(false);
  const usable =
    handsEnabled &&
    !!camera
      ?.getVideoTracks()
      .some((track) => track.enabled && track.readyState === "live");
  function finish(allowDismiss = false, commit = true, opened = false) {
    if (allowDismiss && removeArmed.current) onDismiss?.();
    else if (
      commit && opened && gesture.current?.mode === "move" &&
      !gesture.current.moved && gesture.current.stationaryPresentation &&
      performance.now() - gesture.current.startedAt >= 230
    ) {
      onUpdate({ roomPresentation: gesture.current.stationaryPresentation, roomScale: 1 });
    } else if (commit && gesture.current && draftRef.current) {
      const presentation =
        gesture.current.mode === "resize"
          ? rawScale.current < 0.72
            ? "minimized"
            : rawScale.current > 1.42
              ? "expanded"
              : "normal"
          : draftRef.current.roomPresentation;
      onUpdate({
        ...draftRef.current,
        ...(presentation ? { roomPresentation: presentation } : {}),
      });
    }
    if (gesture.current) resizeQuietUntil.current = performance.now() + 220;
    gesture.current = null;
    draftRef.current = null;
    resizePose.current = null;
    removeArmed.current = false;
    setHeld(false);
    setRemoving(false);
    setDraft(null);
  }
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const priorCamera = useRef(camera);
  useEffect(() => {
    if (priorCamera.current !== camera) {
      finishRef.current();
      priorCamera.current = camera;
    }
  }, [camera]);
  useEffect(() => {
    if (previousCard.current !== own?.card.id) {
      finishRef.current(false, false);
      waitForRelease.current = false;
      previousCard.current = own?.card.id;
    } else if (!usable) finishRef.current();
  }, [usable, own?.card.id]);
  useFaceClearance(root, cards.length > 0);
  const traces = useRef<SVGSVGElement>(null);
  useHandPlacement(
    usable,
    camera,
    root,
    (point, pinching, span, hand, detected) => {
      if (pen.current !== null || (!gesture.current && drawing.hand(hand, detected, fingerEnabled))) {
        if (gesture.current) finish();
        return;
      }
      const stage = root.current,
        element = stage?.querySelector<HTMLElement>(
          '[data-editable="true"][data-card-id="' +
            CSS.escape(own?.card.id ?? "") +
            '"]',
        );
      if (!stage || !element) return;
      const bounds = stage.getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      const now = performance.now();
      const active = gesture.current;
      const trackingHand = active?.mode === "move"
        ? detected?.find(candidate => candidate.id === active.handId)
        : hand;
      const palm = trackingHand?.palm ?? point;
      const inside = (p: RoomPlacement, margin = 26) => {
        const x = bounds.left + p.x * bounds.width;
        const y = bounds.top + p.y * bounds.height;
        return x >= rect.left - margin && x <= rect.right + margin &&
          y >= rect.top - margin && y <= rect.bottom + margin;
      };
      // Once held, an uncertain pose keeps the grab. Only a recognized open
      // palm (or a hand lost beyond the tracker grace window) ends it.
      const moving = trackingHand?.fist === true ||
        (active?.mode === "move" && !!trackingHand && !trackingHand.open);
      if (active?.mode === "move" && !trackingHand) {
        finish(false);
        return;
      }
      if (!moving && span === undefined) {
        if (gesture.current) finish(!!trackingHand?.open, true, !!trackingHand?.open);
        waitForRelease.current = false;
        const previous = resizePose.current;
        if (!hand || !inside(palm) || now < resizeQuietUntil.current) {
          resizePose.current = null;
          return;
        }
        if (!hand.pose) {
          if (previous && now - previous.lastSeen > 330) resizePose.current = null;
          return;
        }
        if (!previous || previous.id !== hand.id ||
          Math.hypot((previous.point.x - palm.x) * bounds.width, (previous.point.y - palm.y) * bounds.height) > 65) {
          resizePose.current = { id: hand.id, pose: hand.pose, since: now, lastSeen: now, point: palm };
          return;
        }
        if (previous.pose === hand.pose) {
          previous.lastSeen = now;
          return;
        }
        // Require a deliberate start pose before interpreting a finger transition.
        if (now - previous.since < 85) return;
        onUpdate({
          roomPresentation: hand.pose === "spread" ? "expanded" : "minimized",
          roomScale: 1,
        });
        resizePose.current = null;
        resizeQuietUntil.current = now + 160;
        return;
      }
      if ((!pinching && !moving) || waitForRelease.current) return;
      const priorPose = resizePose.current;
      resizePose.current = null;
      const mode = moving ? "move" : "resize";
      if (mode === "move") point = palm;
      if (gesture.current && gesture.current.mode !== mode) {
        const wasResizing = gesture.current.mode === "resize";
        finish();
        if (wasResizing) {
          waitForRelease.current = true;
          return;
        }
      }
      if (!gesture.current) {
        if (element.dataset.faceCovered === "true" ||
          !(inside(point) || (moving && trackingHand && inside(trackingHand.grip)))) {
          return;
        }
        if (mode === "move") setHeld(true);
        gesture.current =
          mode === "resize"
            ? {
                mode,
                span: Math.max(0.03, span!),
                scale:
                  own?.card.roomScale ??
                  rect.width / baseCardWidth(bounds.width, bounds.height),
              }
            : {
                mode,
                start: point,
                handId: trackingHand?.id,
                startedAt: now,
                moved: false,
                stationaryPresentation: own?.card.roomPresentation === "minimized"
                  ? "expanded"
                  : priorPose?.pose === "spread" && now - priorPose.since > 85
                    ? "minimized" : undefined,
                origin: {
                  x: bound(
                    (rect.left - bounds.left) /
                      Math.max(1, bounds.width - rect.width),
                  ),
                  y: bound(
                    (rect.top - bounds.top) /
                      Math.max(1, bounds.height - rect.height),
                  ),
                },
              };
      }
      const current = gesture.current;
      let next: CardUpdate;
      if (current.mode === "resize" && span !== undefined) {
        rawScale.current = (current.scale * span) / current.span;
        next = {
          roomScale: resizeFromSpan(current.span, span, current.scale),
          roomPresentation: "normal",
        };
      } else if (current.mode === "move") {
        const drop = stage.querySelector(".card-drop-target")?.getBoundingClientRect();
        const x = bounds.left + point.x * bounds.width;
        const y = bounds.top + point.y * bounds.height;
        const dx = point.x - current.start.x;
        const dy = point.y - current.start.y;
        current.moved ||= Math.hypot(dx * bounds.width, dy * bounds.height) > 28;
        const atEdge = (point.x < 0.02 && dx < -0.10) ||
          (point.x > 0.98 && dx > 0.10);
        const overDrop = !!drop && x >= drop.left && x <= drop.right &&
          y >= drop.top && y <= drop.bottom && Math.hypot(dx, dy) > 0.08;
        removeArmed.current = atEdge || overDrop;
        setRemoving(removeArmed.current);
        next = {
          roomPlacement: {
            x: bound(
              current.origin.x +
                ((point.x - current.start.x) * bounds.width) /
                  Math.max(1, bounds.width - rect.width),
            ),
            y: bound(
              current.origin.y +
                ((point.y - current.start.y) * bounds.height) /
                  Math.max(1, bounds.height - rect.height),
            ),
          },
        };
      } else return;
      draftRef.current = { ...draftRef.current, ...next };
      setDraft(draftRef.current);
      if (now - lastSend.current > 90) {
        onUpdate(draftRef.current);
        lastSend.current = now;
      }
    },
    traces,
  );
  const fingers = [0, 1, 2, 3, 4, 5];
  const solid = drawing.shape ?? sharedSketch;
  const place = drawing.shape ? drawing.placement : solid?.placement ?? defaultSketchPlacement;
  function pointer(event: { clientX: number; clientY: number }) {
    const rect = root.current!.getBoundingClientRect();
    return {
      x: bound((event.clientX - rect.left) / rect.width),
      y: bound((event.clientY - rect.top) / rect.height),
    };
  }
  return (
    <div
      className="room-card-layer"
      ref={root}
      data-drawing={drawing.mode === "drawing"}
    >
      <details className="room-draw-ui">
        <summary aria-label="Drawing tools" title="Drawing tools"><Pencil size={17} /></summary>
        <div className="room-draw-menu">
        <button
          type="button"
          aria-pressed={fingerEnabled}
          onClick={() => setFingerEnabled(!fingerEnabled)}
        >
          {fingerEnabled ? "Disable finger drawing" : "Enable finger drawing"}
        </button>
        <button
          type="button"
          aria-pressed={drawing.mode === "drawing"}
          onClick={event => {
            if (drawing.mode === "drawing") {
              drawing.finish();
              event.currentTarget.closest("details")?.removeAttribute("open");
            } else drawing.start();
          }}
        >
          <Pencil size={15} />{" "}
          {drawing.mode === "drawing" ? "Finish drawing" : "Draw"}
        </button>
        {drawing.mode !== "drawing" && (
          <details className="room-starters">
            <summary>Shapes</summary>
            <div>
              {(["box", "round"] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={(event) => {
                    event.currentTarget
                      .closest("details")
                      ?.removeAttribute("open");
                    drawing.starter(preset);
                  }}
                >
                  {preset === "box" ? "Box" : "Round"}
                </button>
              ))}
            </div>
          </details>
        )}
        {(drawing.strokes.length > 0 || drawing.shape) && (
          <button type="button" onClick={drawing.clear}>Clear</button>
        )}
        {drawing.shape && drawing.mode !== "drawing" && (
          <>
            {drawing.mode === "solid" && (
              <button
                type="button"
                aria-label="Turn 3D sketch"
                onClick={drawing.turn}
              >
                <RotateCw size={15} />
              </button>
            )}
            <button type="button" onClick={drawing.share}>
              Share sketch
            </button>
          </>
        )}
        {drawing.hint && (
          <span role="status">
            {drawing.gripped ? "Turning the figure…" : drawing.hint}
          </span>
        )}
        {drawing.mode === "drawing" && !drawing.hint && (
          <span>{fingerEnabled ? "Point your index finger to draw. Curl it to lift." : "Draw with a mouse or touch. Finish to make it 3D."}</span>
        )}
        </div>
      </details>
      {held && onDismiss && (
        <button type="button" className="card-drop-target" data-armed={removing} onClick={() => { finish(); onDismiss(); }}>
          <Trash2 size={16} /> {removing ? "Open your hand to remove" : "Drop here to remove"}
        </button>
      )}
      {drawing.mode === "drawing" && (
        <svg
          className="room-ink"
          data-active={drawing.mode === "drawing"}
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          aria-label="Drawing surface"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            drawing.lift();
            pen.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            drawing.add(pointer(e));
          }}
          onPointerMove={(e) => {
            if (pen.current === e.pointerId) drawing.add(pointer(e));
          }}
          onLostPointerCapture={() => {
            pen.current = null;
            drawing.lift();
          }}
          onPointerUp={() => {
            pen.current = null;
            drawing.lift();
          }}
        >
          {drawing.strokes.map((stroke, index) => <BoardStroke key={index} stroke={stroke} />)}
        </svg>
      )}
      {drawing.tip && (
        <span
          className="room-pencil-tip"
          style={{
            left: drawing.tip.x * 100 + "%",
            top: drawing.tip.y * 100 + "%",
          }}
        />
      )}
      {solid && drawing.mode !== "drawing" && (
        <section
          className={
            "room-sketch-model" + (drawing.shape ? " own-meeting-solid" : "")
          }
          aria-label="Shared sketch"
          data-carrying={drawing.carrying}
          style={{ left: place.x * 100 + "%", top: place.y * 100 + "%",
            translate: `-${place.x * 100}% -${place.y * 100}%` }}
        >
          {solid.closed === false && !solid.strokes ? (
            <svg
              className="shared-open-sketch"
              viewBox="0 0 240 240"
              aria-label="Shared drawing"
            >
              <polyline
                points={solid.points.map((point) => point.join(",")).join(" ")}
              />
            </svg>
          ) : (
            <Suspense fallback={<span>Preparing 3D view…</span>}>
              <MeetingSolid
                shape={solid}
                rotation={
                  drawing.shape
                    ? drawing.rotation
                    : (solid.rotation ?? frontRotation)
                }
                onOrbit={drawing.shape ? drawing.orient : undefined}
              />
              {drawing.shape && (
                <button type="button" className="sketch-move-handle" aria-label="Move 3D drawing"
                  title="Drag to move"
                  onPointerDown={event => {
                    if (event.button !== 0) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drawing.drag(pointer(event), "start");
                  }}
                  onPointerMove={event => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) drawing.drag(pointer(event), "move");
                  }}
                  onPointerUp={event => drawing.drag(pointer(event), "release")}
                  onLostPointerCapture={event => drawing.drag(pointer(event), "cancel")}>
                  <Move size={17} />
                </button>
              )}
              {drawing.shape && (
                <label className="room-model-depth">
                  Depth
                  <input
                    type="range"
                    aria-label="Figure depth"
                    min=".1"
                    max=".9"
                    step=".02"
                    value={drawing.shape.depth ?? 0.36}
                    onChange={(event) =>
                      drawing.changeDepth(Number(event.target.value))
                    }
                    onPointerUp={drawing.share}
                    onKeyUp={drawing.share}
                    onBlur={drawing.share}
                  />
                </label>
              )}
            </Suspense>
          )}
        </section>
      )}

      {drawing.carrying && (
        <button type="button" className="card-drop-target sketch-trash" data-armed={drawing.trashReady}
          onClick={drawing.clear}>
          <Trash2 size={17} /> {drawing.trashReady ? "Release to delete drawing" : "Drop drawing here"}
        </button>
      )}
      {cards.map((entry) => (
        <MovableRoomCard
          key={entry.ownerId + ":" + entry.card.id}
          card={entry.card}
          editable={entry.isSelf}
          grabbed={entry.isSelf && held}
          onDismiss={entry.isSelf ? onDismiss : undefined}
          prompt={entry.prompt}
          override={entry.isSelf ? draft : null}
          onUpdate={onUpdate}
        />
      ))}
      {usable && (
        <svg ref={traces} className="room-finger-traces"
          viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          {[0, 1].map(index => (
            <g key={index} visibility="hidden">
              {fingers.map((_, finger) => (
                <polyline key={finger} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
