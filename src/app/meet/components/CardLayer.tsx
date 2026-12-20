import { lazy, memo, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Pencil } from "@/app/components/InkIcons";
import { RotateCw, Trash2 } from "lucide-react";
import type { MeetingSketch } from "@stash/meeting-spec";
import { frontRotation } from "../lib/figure-rotation";
import { defaultSketchPlacement, useRoomDrawing } from "../hooks/useRoomDrawing";
import { chartFor } from "../../dashboard/chartSummary";
import { ChartInsight } from "../../dashboard/ChartInsight";
import { VaultMiniChart } from "../../dashboard/VaultMiniChart";
import type { CardSpec, VaultChart } from "@stash/card-spec";
import { useFaceClearance } from "../hooks/useFaceClearance";
import { MovableRoomCard, RoomCard } from "./RoomCard";
import { AnswerReveal } from '@/app/components/AnswerReveal';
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
  visualization?: VaultChart;
  companion?: VaultChart;
  ownerId: string;
  ownerName: string;
  prompt?: string;
  isSelf: boolean;
  pending?: boolean;
  fixedAnswerAnchor?: boolean;
  renderContent?: (collapsed: boolean) => ReactNode;
}
type Gesture =
  | {
      mode: "move";
      start: RoomPlacement;
      origin: RoomPlacement;
      handId?: string;
      byPinch: boolean;
    }
  | { mode: "resize"; span: number; scale: number };
// Each viewer may order the grid differently. Keep placement relative to
// the owner's visible tile, intersected with the area clear of the docks.
function CardSeat({owner, children}: {owner:string; children:ReactNode}) {
  const seat = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = seat.current!;
    const layer = el.parentElement!;
    const canvas = layer.parentElement!;
    const size = new ResizeObserver(measure);
    function measure() {
      const tile = Array.from(canvas.querySelectorAll<HTMLElement>(".native-grid [data-seat]"))
        .find(node=>node.dataset.seat===owner);
      if (!tile) {
        el.removeAttribute("style");
        return;
      }
      const r = tile.getBoundingClientRect();
      const b = layer.getBoundingClientRect();
      const gap = 8;
      el.style.inset = [Math.max(0,r.top-b.top+gap), Math.max(0,b.right-r.right+gap),
        Math.max(0,b.bottom-r.bottom+gap), Math.max(0,r.left-b.left+gap)].map(n=>n+"px").join(" ");
    }
    function observe() {
      size.disconnect();
      size.observe(layer);
      canvas.querySelectorAll(".native-grid [data-seat]").forEach(tile=>size.observe(tile));
      measure();
    }
    const changes = new MutationObserver(events=>{
      if(events.some(e=>e.target===canvas || (e.target as Element).classList?.contains("native-grid"))) observe();
    });
    changes.observe(canvas,{childList:true,subtree:true});
    observe();
    return ()=>{size.disconnect();changes.disconnect()};
  },[owner]);
  return <div className="card-seat" data-local={!owner || undefined} ref={seat}>{children}</div>;
}

export function CardLayer({
  cards,
  camera,
  onUpdate,
  onInsightUpdate,
  handsEnabled,
  publishSketch,
  onDismiss,
  sharedSketch,
  seatId,
  drawingDock,
}: {
  cards: StageCard[];
  camera: MediaStream | null;
  onUpdate: (patch: CardUpdate) => void;
  onInsightUpdate?: (patch: CardUpdate) => void;
  handsEnabled: boolean;
  onDismiss?: () => void;
  publishSketch: (sketch: MeetingSketch | null) => boolean;
  sharedSketch?: MeetingSketch;
  seatId: string | null;
  drawingDock: HTMLDivElement | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const drawing = useRoomDrawing(root, publishSketch);
  const pen = useRef<number | null>(null);
  const [fingerEnabled, setFingerEnabled] = useState(true);
  const [moveWithPointer, setMoveWithPointer] = useState(false);
  const [held, setHeld] = useState(false);
  const [removing, setRemoving] = useState(false);
  const removeArmed = useRef(false);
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
    spanRatio = useRef(1),
    lastSend = useRef(0);
  const own = cards.find((card) => card.isSelf && !card.pending);
  // Sync companion Insight card movement/resize/dismissal on the card itself so peers stay aligned.
  const [insight, setInsight] = useState<{ id: string; patch: CardUpdate; hidden?: boolean }>();
  const targetingInsight = useRef(false);
  const ownInsight = insight?.id === own?.card.id ? insight : undefined;
  function updateInsight(patch: CardUpdate) {
    if (!own) return;
    const id = own.card.id;
    setInsight(prev => ({ id, patch: { ...(prev?.id === id ? prev.patch : {}), ...patch } }));
    const syncedPatch: CardUpdate = {
      ...(patch.roomPlacement !== undefined ? { insightPlacement: patch.roomPlacement } : {}),
      ...(patch.roomScale !== undefined ? { insightScale: patch.roomScale } : {}),
      ...(patch.roomPresentation !== undefined ? { insightPresentation: patch.roomPresentation } : {}),
    };
    if (Object.keys(syncedPatch).length) onInsightUpdate?.(syncedPatch);
  }
  function dismissInsight() {
    if (!own) return;
    setInsight({ id: own.card.id, patch: {}, hidden: true });
    onInsightUpdate?.({ insightHidden: true });
  }
  function updateTarget(patch: CardUpdate) {
    if (targetingInsight.current) updateInsight(patch);
    else onUpdate(patch);
  }
  const previousCard = useRef(own?.card.id),
    waitForRelease = useRef(false);
  const usable =
    handsEnabled &&
    !!camera
      ?.getVideoTracks()
      .some((track) => track.enabled && track.readyState === "live");
  function finish(allowDismiss = false, commit = true) {
    if (allowDismiss && removeArmed.current) {
      if (targetingInsight.current) dismissInsight();
      else onDismiss?.();
    }
    else if (commit && gesture.current && draftRef.current) {
      const presentation =
        gesture.current.mode === "resize"
          ? spanRatio.current < 0.82
            ? "minimized"
            : spanRatio.current > 1.24
              ? "expanded"
              : "normal"
          : draftRef.current.roomPresentation;
      updateTarget({
        ...draftRef.current,
        ...(presentation ? { roomPresentation: presentation } : {}),
      });
    }
    gesture.current = null;
    draftRef.current = null;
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
      setInsight(undefined);
    } else if (!usable) finishRef.current();
  }, [usable, own?.card.id]);
  useFaceClearance(root, cards.length > 0);
  useHandPlacement(
    usable,
    camera,
    root,
    (point, pinching, span, hand, detected) => {
      if (pen.current !== null || (!gesture.current && drawing.hand(hand, detected, fingerEnabled))) {
        if (gesture.current) finish();
        return;
      }
      const stage = root.current;
      if (!stage || !own) return;
      const bounds = stage.getBoundingClientRect();
      const primary = stage.querySelector<HTMLElement>('[data-editable="true"][data-card-id="' + CSS.escape(own.card.id) + '"]');
      const secondary = stage.querySelector<HTMLElement>('[data-editable="true"][data-card-id="' + CSS.escape(own.card.id + "-insight") + '"]');
      if (!primary) return;
      if (!gesture.current) {
        const target = span !== undefined ? point : hand?.fist ? hand.palm : hand?.grip ?? point;
        const x = bounds.left + target.x * bounds.width;
        const y = bounds.top + target.y * bounds.height;
        const distance = (el: HTMLElement) => {
          const r = el.getBoundingClientRect();
          return Math.hypot(Math.max(0, r.left - x, x - r.right), Math.max(0, r.top - y, y - r.bottom));
        };
        targetingInsight.current = !!secondary && distance(secondary) < distance(primary);
      }
      const element = targetingInsight.current ? secondary : primary;
      if (!element) { finish(false, false); return; }
      const rect = element.getBoundingClientRect();
      const seat = element.parentElement!.getBoundingClientRect();
      const now = performance.now();
      const active = gesture.current;
      // Let a stable second grip promote a move into resize.
      if (active?.mode === "move" && span !== undefined && span >= 0.08) {
        finish(false);
        return;
      }
      const trackingHand = active?.mode === "move"
        ? detected?.find(candidate => candidate.id === active.handId)
        : hand;
      const palm = trackingHand?.palm ?? point;
      const inside = (p: RoomPlacement, margin = Math.min(58, Math.max(32, rect.width * .22))) => {
        const x = bounds.left + p.x * bounds.width;
        const y = bounds.top + p.y * bounds.height;
        return x >= rect.left - margin && x <= rect.right + margin &&
          y >= rect.top - margin && y <= rect.bottom + margin;
      };
      // A single pinch tracks the fingertips. A fist tracks the palm.
      // Two grips reserve the distance between hands for resizing.
      const byPinch = active?.mode === "move" ? active.byPinch :
        !!trackingHand?.pinching && !trackingHand.fist && !trackingHand.open;
      const moving = span === undefined && !!trackingHand && (byPinch
        ? trackingHand.pinching && !trackingHand.open
        : trackingHand.fist || (active?.mode === "move" && !trackingHand.open));
      if (active?.mode === "move" && !trackingHand) {
        finish(false);
        return;
      }
      if (!moving && span === undefined) {
        if (gesture.current) finish(byPinch || !!trackingHand?.open);
        waitForRelease.current = false;
        return;
      }
      if ((!pinching && !moving) || waitForRelease.current) return;
      if (span !== undefined && !active && span < 0.08) return;
      const mode = moving ? "move" : "resize";
      if (mode === "move") point = byPinch && trackingHand ? trackingHand.grip : palm;
      if (gesture.current && gesture.current.mode !== mode) {
        const wasResizing = gesture.current.mode === "resize";
        finish();
        if (wasResizing) {
          waitForRelease.current = true;
          return;
        }
      }
      if (!gesture.current) {
        // Both grips can be outside a small card while straddling it.
        const grasped = moving && trackingHand && (inside(trackingHand.grip) || inside(trackingHand.index));
        if (!inside(point) && !grasped) {
          return;
        }
        if (mode === "move") setHeld(true);
        gesture.current =
          mode === "resize"
            ? {
                mode,
                span: Math.max(0.03, span!),
                scale:
                  (targetingInsight.current
                    ? ownInsight?.patch.roomScale ?? own.card.insightScale
                    : own.card.roomScale) ??
                  rect.width / baseCardWidth(seat.width, seat.height),
              }
            : {
                mode,
                start: point,
                handId: trackingHand?.id,
                byPinch,
                origin: {
                  x: bound(
                    (rect.left - seat.left) /
                      Math.max(1, seat.width - rect.width),
                  ),
                  y: bound(
                    (rect.top - seat.top) /
                      Math.max(1, seat.height - rect.height),
                  ),
                },
              };
      }
      const current = gesture.current;
      let next: CardUpdate;
      if (current.mode === "resize" && span !== undefined) {
        spanRatio.current = span / current.span;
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
        const atEdge = (x < seat.left + 10 && dx * bounds.width < -seat.width * .14) ||
          (x > seat.right - 10 && dx * bounds.width > seat.width * .14);
        const overDrop = !!drop && x >= drop.left && x <= drop.right &&
          y >= drop.top && y <= drop.bottom && Math.hypot(dx, dy) > 0.08;
        removeArmed.current = atEdge || overDrop;
        setRemoving(removeArmed.current);
        next = {
          roomPlacement: {
            x: bound(
              current.origin.x +
                ((point.x - current.start.x) * bounds.width) /
                  Math.max(1, seat.width - rect.width),
            ),
            y: bound(
              current.origin.y +
                ((point.y - current.start.y) * bounds.height) /
                  Math.max(1, seat.height - rect.height),
            ),
          },
        };
      } else return;
      draftRef.current = { ...draftRef.current, ...next };
      setDraft(draftRef.current);
      if (now - lastSend.current > 90) {
        updateTarget(draftRef.current);
        lastSend.current = now;
      }
    },
  );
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
      {drawingDock && createPortal(<details className="room-draw-ui">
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
            } else {
              setMoveWithPointer(false);
              drawing.start();
            }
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
            <button type="button" aria-pressed={moveWithPointer} onClick={event => {
              setMoveWithPointer(!moveWithPointer);
              event.currentTarget.closest("details")?.removeAttribute("open");
            }}>
              {moveWithPointer ? "Rotate with mouse" : "Move with mouse"}
            </button>
            <label className="room-model-depth">
              Depth
              <input type="range" aria-label="Figure depth" min=".1" max=".9" step=".02"
                value={drawing.shape.depth ?? 0.36}
                onChange={event => drawing.changeDepth(Number(event.target.value))}
                onPointerUp={drawing.share} onKeyUp={drawing.share} onBlur={drawing.share} />
            </label>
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
        {drawing.mode === "drawing" && fingerEnabled && (
          <span className="room-pen-status" role="status">
            {drawing.inking ? "Drawing" : drawing.tip ? "Fingertip tracked" : "Show your hand to the camera"}
          </span>
        )}
        {drawing.mode === "drawing" && !drawing.hint && (
          <span>{fingerEnabled ? "Extend your index finger to draw. Curl it to lift." : "Draw with a mouse or touch. Finish to make it 3D."}</span>
        )}
        </div>
      </details>, drawingDock)}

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
          data-inking={drawing.inking}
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
                moveWithPointer={moveWithPointer}
                onMove={drawing.shape ? (clientX, clientY, phase) =>
                  drawing.drag(pointer({ clientX, clientY }), phase) : undefined}
              />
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
      {cards.map((entry) => {
        const chart = chartFor(entry.card, entry.visualization);
        const paired = !!chart && !entry.card.insightHidden && !(entry.isSelf && ownInsight?.hidden);
        const left = entry.card.roomPlacement ? entry.card.roomPlacement.x < .5 : entry.card.position === "left";
        const figures = entry.card.blocks.flatMap(b => b.kind === "metric_row" ? b.items : []);
        const secondaryActive = entry.isSelf && targetingInsight.current;
        return (
          <CardSeat key={entry.isSelf ? entry.ownerId + ':local-answer' : entry.ownerId + ':' + entry.card.id} owner={entry.isSelf ? "" : entry.ownerId}>
            {entry.isSelf && held && onDismiss && (
              <button type="button" className="card-drop-target" data-armed={removing} onClick={() => {
                finish();
                if (secondaryActive) dismissInsight();
                else onDismiss();
              }}>
                <Trash2 size={16} /> {removing ? "Open your hand to remove" : "Drop here to remove"}
              </button>
            )}
            <MovableRoomCard
              card={entry.card}
              fixedAnswerAnchor={entry.fixedAnswerAnchor}
              paired={paired}
              renderContent={collapsed => <AnswerReveal pending={!!entry.pending} label={entry.pending ? entry.card.title : undefined}>
                {entry.renderContent ? entry.renderContent(collapsed) : chart ?
                <article className="stage-fact stage-fact-live" data-collapsed={collapsed}>
                  <h3>{chart.measure}</h3>
                  {!collapsed && <>
                    {figures.map(item => <p key={item.label}>{item.label} <b>{item.value}</b></p>)}
                    <VaultMiniChart chart={chart} />
                  </>}
                </article> : <RoomCard card={entry.card} collapsed={collapsed} onAir prompt={entry.prompt} />}
              </AnswerReveal>}
              editable={entry.isSelf && !entry.pending}
              grabbed={entry.isSelf && held && !secondaryActive}
              onDismiss={entry.isSelf ? onDismiss : undefined}
              prompt={entry.prompt}
              override={entry.isSelf && !secondaryActive ? draft : null}
              onUpdate={onUpdate}
            />
            {chart && paired && <MovableRoomCard
              card={{ ...entry.card, id: entry.card.id + "-insight", title: chart.measure + " insight",
                roomPresentation: entry.card.insightPresentation ?? "normal",
                roomScale: entry.card.insightScale ?? 1,
                roomPlacement: entry.card.insightPlacement ?? { x: left ? 1 : 0, y: .08 } }}
              paired editable={entry.isSelf} grabbed={secondaryActive && held}
              override={entry.isSelf ? { ...ownInsight?.patch, ...(secondaryActive ? draft : {}) } : null}
              onUpdate={updateInsight} onDismiss={entry.isSelf ? dismissInsight : undefined}
              renderContent={collapsed => <ChartInsight chart={chart} companion={entry.companion} card={entry.card} compact collapsed={collapsed} />}
            />}
          </CardSeat>
        );
      })}

    </div>
  );
}
