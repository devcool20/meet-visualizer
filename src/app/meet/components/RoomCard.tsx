import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { CardSpec } from "@stash/card-spec";
import {
  bound,
  displayCardSize,
  type CardUpdate,
  type RoomPlacement,
} from "../lib/card-layout";
import "./room-card.css";

function shortFact(text: string) {
  const sentence = text.trim().split(/(?<=[.!?])\s+/)[0];
  if (sentence.length <= 100) return sentence;
  return sentence.slice(0, 98).replace(/\s+\S*$/, "") + "…";
}

export function RoomCard({
  card,
  collapsed = false,
}: {
  card: CardSpec;
  collapsed?: boolean;
}) {
  const image = card.blocks.find((block) => block.kind === "image");
  const [failed, setFailed] = useState<string>();
  const imageVisible = image && failed !== image.url;
  const metrics = card.blocks
    .find((block) => block.kind === "metric_row")
    ?.items.slice(0, 2);
  const bullets = card.blocks.find((block) => block.kind === "bullets")?.items;
  const chart = card.blocks.find(
    (block) => block.kind === "bar_chart" || block.kind === "line_chart",
  );
  const paragraph = card.blocks.find((block) => block.kind === "text")
    ?.paragraphs[0];
  const statuses = card.blocks
    .find((block) => block.kind === "status_list")
    ?.rows.filter((row) => !/^(source:|unverified)/i.test(row.text))
    .map((row) => row.text);
  const facts = (
    bullets?.length
      ? bullets
      : [paragraph || card.subtitle, ...(statuses ?? [])]
  ).filter(Boolean) as string[];
  return (
    <article className="stage-fact" data-collapsed={collapsed}>
      <h3 title={card.title}>{card.title}</h3>
      {!collapsed && (
        <div className="stage-fact-body">
          {imageVisible && (
            <img
              src={image.url}
              alt={image.alt ?? ""}
              onError={() => setFailed(image.url)}
            />
          )}
          <div>
            {metrics?.length
              ? metrics.map((item, i) => (
                  <p key={i}>
                    <strong>{item.value}</strong>
                    <small>{item.label}</small>
                  </p>
                ))
              : chart?.series.length
                ? [chart.series[0], ...chart.series.slice(-1)]
                    .filter((point, i, list) => i === 0 || point !== list[0])
                    .map((point, i) => (
                      <p key={i}>
                        <strong>
                          {point.value}
                          {chart.unit}
                        </strong>
                        <small>{point.label}</small>
                      </p>
                    ))
                : facts
                    .slice(0, 2)
                    .map((fact, i) => <p key={i}>{shortFact(fact)}</p>)}
          </div>
        </div>
      )}
    </article>
  );
}

export function MovableRoomCard({
  card,
  editable,
  onUpdate,
  override,
}: {
  card: CardSpec;
  editable: boolean;
  onUpdate?: (patch: CardUpdate) => void;
  override?: CardUpdate | null;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<RoomPlacement | null>(null);
  const [area, setArea] = useState({ width: 1, height: 1, cardHeight: 0 });
  const resolved = { ...card, ...override };
  const placement = draft ??
    resolved.roomPlacement ?? {
      x: resolved.position === "left" ? 0 : 1,
      y: 0.24,
    };
  const { width } = displayCardSize(resolved, area.width, area.height);
  const freeX = Math.max(0, area.width - width),
    freeY = Math.max(0, area.height - area.cardHeight);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    origin: RoomPlacement;
  } | null>(null);
  useLayoutEffect(() => {
    const el = node.current,
      parent = el?.parentElement;
    if (!el || !parent) return;
    const measure = () =>
      setArea({
        width: parent.clientWidth,
        height: parent.clientHeight,
        cardHeight: el.offsetHeight,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  function positionAt(e: PointerEvent) {
    const start = drag.current!;
    return {
      x: bound(start.origin.x + (e.clientX - start.x) / Math.max(1, freeX)),
      y: bound(start.origin.y + (e.clientY - start.y) / Math.max(1, freeY)),
    };
  }
  return (
    <div
      ref={node}
      className="room-card-position stage-fact-position"
      data-card-id={card.id}
      data-editable={editable}
      data-presentation={resolved.roomPresentation ?? "normal"}
      tabIndex={editable ? 0 : undefined}
      aria-label={
        editable ? card.title + ". Use arrow keys to move." : undefined
      }
      style={{ width, left: placement.x * freeX, top: placement.y * freeY }}
      onPointerDown={(e) => {
        if (!editable || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          origin: placement,
        };
      }}
      onPointerMove={(e) => {
        if (drag.current?.id === e.pointerId) setDraft(positionAt(e));
      }}
      onPointerUp={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        onUpdate?.({ roomPlacement: positionAt(e) });
        drag.current = null;
        setDraft(null);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
        setDraft(null);
      }}
      onKeyDown={(e) => {
        const d: Record<string, [number, number]> = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        };
        if (!editable || !d[e.key]) return;
        e.preventDefault();
        onUpdate?.({
          roomPlacement: {
            x: bound(placement.x + d[e.key][0] * 0.05),
            y: bound(placement.y + d[e.key][1] * 0.05),
          },
        });
      }}
    >
      <RoomCard
        card={card}
        collapsed={resolved.roomPresentation === "minimized"}
      />
    </div>
  );
}
