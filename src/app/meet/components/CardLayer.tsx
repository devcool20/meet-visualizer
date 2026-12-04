import { useEffect, useRef, useState } from "react";
import type { CardSpec } from "@stash/card-spec";
import { Hand } from "lucide-react";
import { MovableRoomCard } from "./RoomCard";
import {
  baseCardWidth,
  bound,
  resizeFromSpan,
  type CardUpdate,
  type RoomPlacement,
} from "../lib/card-layout";
import { useHandPlacement } from "../hooks/useHandPlacement";

export interface StageCard {
  card: CardSpec;
  ownerId: string;
  ownerName: string;
  isSelf: boolean;
}
type Gesture =
  | { mode: "move"; start: RoomPlacement; origin: RoomPlacement }
  | { mode: "resize"; span: number; scale: number };
export function CardLayer({
  cards,
  camera,
  onUpdate,
  onDismiss,
  handsEnabled,
  onHandsChange,
}: {
  cards: StageCard[];
  camera: MediaStream | null;
  onUpdate: (patch: CardUpdate) => void;
  onDismiss: () => void;
  handsEnabled: boolean;
  onHandsChange: (enabled: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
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
    !!own &&
    !!camera?.getVideoTracks().some((track) => track.enabled && track.readyState === "live");
  function finish() {
    if (gesture.current && draftRef.current) {
      const presentation =
        gesture.current.mode === "resize"
          ? rawScale.current < 0.53
            ? "minimized"
            : rawScale.current > 2.8
              ? "expanded"
              : "normal"
          : draftRef.current.roomPresentation;
      onUpdate({ ...draftRef.current, ...(presentation ? { roomPresentation: presentation } : {}) });
    }
    gesture.current = null;
    draftRef.current = null;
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
      gesture.current = null;
      draftRef.current = null;
      setDraft(null);
      waitForRelease.current = false;
      previousCard.current = own?.card.id;
    } else if (!usable) finishRef.current();
  }, [usable, own?.card.id]);
  const { status, cursors } = useHandPlacement(usable, camera, (point, pinching, span) => {
    const stage = root.current,
      element = stage?.querySelector<HTMLElement>('[data-card-id="' + CSS.escape(own?.card.id ?? "") + '"]');
    if (!stage || !element) return;
    if (!pinching) {
      finish();
      waitForRelease.current = false;
      return;
    }
    if (waitForRelease.current) return;
    const bounds = stage.getBoundingClientRect(),
      rect = element.getBoundingClientRect();
    const mode = span !== undefined ? "resize" : "move";
    if (gesture.current && gesture.current.mode !== mode) {
      const wasResizing = gesture.current.mode === "resize";
      finish();
      if (wasResizing) {
        waitForRelease.current = true;
        return;
      }
    }
    if (!gesture.current) {
      const x = bounds.left + point.x * bounds.width,
        y = bounds.top + point.y * bounds.height;
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return;
      gesture.current =
        mode === "resize"
          ? { mode, span: Math.max(0.03, span!), scale: rect.width / baseCardWidth(bounds.width) }
          : {
              mode,
              start: point,
              origin: own?.card.roomPlacement ?? { x: own?.card.position === "left" ? 0 : 1, y: 0.24 },
            };
    }
    const current = gesture.current;
    let next: CardUpdate;
    if (current.mode === "resize" && span !== undefined) {
      rawScale.current = (current.scale * span) / current.span;
      next = { roomScale: resizeFromSpan(current.span, span, current.scale), roomPresentation: "normal" };
    } else if (current.mode === "move") {
      next = {
        roomPlacement: {
          x: bound(
            current.origin.x +
              ((point.x - current.start.x) * bounds.width) / Math.max(1, bounds.width - rect.width),
          ),
          y: bound(
            current.origin.y +
              ((point.y - current.start.y) * bounds.height) / Math.max(1, bounds.height - rect.height),
          ),
        },
      };
    } else return;
    draftRef.current = { ...draftRef.current, ...next };
    setDraft(draftRef.current);
    if (performance.now() - lastSend.current > 240) {
      onUpdate(draftRef.current);
      lastSend.current = performance.now();
    }
  });
  return (
    <>
      <div className="room-card-layer" ref={root}>
        {cards.map((entry) => (
          <MovableRoomCard
            key={entry.ownerId + ":" + entry.card.id}
            card={entry.card}
            editable={entry.isSelf}
            override={entry.isSelf ? draft : null}
            onUpdate={onUpdate}
            onDismiss={onDismiss}
          />
        ))}
        {usable &&
          cursors.map((cursor, i) => (
            <span
              className="room-hand-cursor"
              key={i}
              data-pinching={cursor.pinching}
              style={{ left: cursor.x * 100 + "%", top: cursor.y * 100 + "%" }}
              aria-hidden="true"
            />
          ))}
      </div>
      {own && (
        <div className="room-hand-tools">
          <button
            type="button"
            title="Use one pinched hand to move, and two to resize. Your camera must be on."
            aria-pressed={handsEnabled}
            onClick={() => {
              finish();
              onHandsChange(!handsEnabled);
            }}
            disabled={!camera?.getVideoTracks().some((track) => track.enabled && track.readyState === "live")}
          >
            <Hand />
            {handsEnabled ? "Stop hand control" : "Use finger controls"}
          </button>
          {handsEnabled && <span role="status">{status}</span>}
        </div>
      )}
    </>
  );
}
