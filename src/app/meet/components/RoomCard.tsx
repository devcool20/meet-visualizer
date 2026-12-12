import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { CardSpec } from "@stash/card-spec";
import {
  bound,
  displayCardSize,
  type CardUpdate,
  type RoomPlacement,
} from "../lib/card-layout";
import "./room-card.css";

function shortFact(text: string, limit = 100) {
  const sentence = text.trim().split(/(?<=[.!?])\s+/)[0];
  if (sentence.length <= limit) return sentence;
  return sentence.slice(0, limit - 2).replace(/\s+\S*$/, "") + "…";
}

export function RoomCard({
  card,
  collapsed = false,
  onAir = false,
  prompt,
}: {
  card: CardSpec;
  collapsed?: boolean;
  onAir?: boolean;
  prompt?: string;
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
  const answerFirst = onAir && !!paragraph && !!prompt && /\?|\b(?:what|which|where|who|when|how|why|best|recommend)\b/i.test(prompt);
  const compactList = onAir && bullets?.length && bullets.every(item => item.length <= 22)
    ? bullets.join(", ") : undefined;
  const statuses = card.blocks
    .find((block) => block.kind === "status_list")
    ?.rows.filter((row) => !/^(source:|unverified)/i.test(row.text))
    .map((row) => row.text);
  const attribution = card.blocks
    .flatMap((block) => block.kind === "status_list" ? block.rows : [])
    .find((row) => /^(source:|calculated in)/i.test(row.text))?.text;
  const facts = (
    answerFirst
      ? [paragraph, ...(bullets ?? [])]
      : compactList ? [compactList] : bullets?.length
      ? bullets
      : [paragraph || card.subtitle, ...(statuses ?? [])]
  ).filter(Boolean) as string[];
  const picture = imageVisible && (
    <img
      className={onAir ? "stage-fact-image" : undefined}
      src={image.url}
      alt={image.alt ?? ""}
      draggable={onAir ? false : undefined}
      onError={() => setFailed(image.url)}
    />
  );
  return (
    <article className={onAir ? "stage-fact stage-fact-live" : "stage-fact"} data-collapsed={collapsed}>
      {onAir && !collapsed && picture}
      <h3 title={card.title}>{card.title}</h3>
      {collapsed && (metrics?.[0] || facts[0]) && (
        <p className="stage-fact-summary">
          {metrics?.[0] ? metrics[0].value + " " + metrics[0].label : shortFact(facts[0])}
        </p>
      )}
      {!collapsed && prompt && prompt.trim().toLowerCase() !== card.title.trim().toLowerCase() && (
        <p className="stage-fact-prompt" title={prompt}>{prompt}</p>
      )}
      {!collapsed && (
        <div className="stage-fact-body">
          {!onAir && picture}
          <div>
            {!answerFirst && metrics?.length
              ? metrics.map((item, i) => (
                  <p key={i}>
                    <strong>{item.value}</strong>
                    <small>{item.label}</small>
                  </p>
                ))
              : !answerFirst && chart?.series.length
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
                    .map((fact, i) => <p key={i}>{shortFact(fact, answerFirst && i === 0 ? 150 : 100)}</p>)}
          </div>
        </div>
      )}
      {onAir && !collapsed && attribution && (
        <p className="stage-fact-attribution" title={attribution}>{attribution}</p>
      )}
    </article>
  );
}

export function MovableRoomCard({
  card,
  editable,
  grabbed,
  onDismiss,
  prompt,
  onUpdate,
  override,
  renderContent,
}: {
  card: CardSpec;
  editable: boolean;
  grabbed?: boolean;
  onDismiss?: () => void;
  prompt?: string;
  onUpdate?: (patch: CardUpdate) => void;
  override?: CardUpdate | null;
  renderContent?: (collapsed: boolean) => ReactNode;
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
      data-grabbed={grabbed}
      data-presentation={resolved.roomPresentation ?? "normal"}
      tabIndex={editable ? 0 : undefined}
      aria-label={
        editable ? card.title + ". Arrow keys move, plus expands, minus minimizes, Delete removes." : undefined
      }
      style={{ width, left: placement.x * freeX, top: placement.y * freeY }}
      onPointerDown={(e) => {
        if (!editable || e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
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
      onDoubleClick={() => { if (editable) onUpdate?.({ roomPresentation: resolved.roomPresentation === "minimized" ? "normal" : "minimized", roomScale: 1 }); }}
      onKeyDown={(e) => {
        const d: Record<string, [number, number]> = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        };
        if (!editable) return;
        if (e.key === "Delete" && onDismiss) {
          e.preventDefault();
          onDismiss();
          return;
        }
        if (["+", "=", "-"].includes(e.key)) {
          e.preventDefault();
          onUpdate?.({ roomPresentation: e.key === "-" ? "minimized" : "expanded", roomScale: 1 });
          return;
        }
        if (!d[e.key]) return;
        e.preventDefault();
        onUpdate?.({
          roomPlacement: {
            x: bound(placement.x + d[e.key][0] * 0.05),
            y: bound(placement.y + d[e.key][1] * 0.05),
          },
        });
      }}
    >
      {editable && onUpdate && <div className="room-card-actions" onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
        <button type="button" aria-label={resolved.roomPresentation === "minimized" ? "Restore card" : "Minimize card"}
          onClick={() => onUpdate({ roomPresentation: resolved.roomPresentation === "minimized" ? "normal" : "minimized", roomScale: 1 })}>{resolved.roomPresentation === "minimized" ? '+' : '-'}</button>
        <button type="button" aria-label={resolved.roomPresentation === "expanded" ? "Reset card size" : "Expand card"}
          onClick={() => onUpdate({ roomPresentation: resolved.roomPresentation === "expanded" ? "normal" : "expanded", roomScale: 1 })}>+</button>
      </div>}
      {renderContent ? renderContent(resolved.roomPresentation === "minimized") : <RoomCard
        card={card}
        onAir
        prompt={prompt}
        collapsed={resolved.roomPresentation === "minimized"}
      />}
    </div>
  );
}
