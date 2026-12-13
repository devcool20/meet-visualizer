import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { CardSpec } from "@stash/card-spec";
import {
  bound,
  displayCardSize,
  type CardUpdate,
  type RoomPlacement,
} from "../lib/card-layout";
import "./room-card.css";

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
  const question = prompt?.trim() || card.title;
  const attribution = card.blocks.flatMap(b => b.kind === "status_list" ? b.rows : [])
    .find(row => /^source:/i.test(row.text))?.text;
  const facts = card.blocks.flatMap(b => b.kind === "text" ? b.paragraphs :
    b.kind === "bullets" ? b.items : b.kind === "status_list" ? b.rows.map(row => row.text)
      .filter(t => !/^(source:|unverified|calculated in|clarification needed)/i.test(t)) : []);
  const figures = card.blocks.flatMap(b => b.kind === "metric_row" ? b.items.map(item=>item.value+" "+item.label)
    : b.kind === "bar_chart" || b.kind === "line_chart" ? b.series.map(p=>p.label+" "+p.value+(b.unit??"")) : []);
  const needsEvidence = figures.length > 0 || /(?:\d|percent|released|launched|founded|according to|flagship|first ever|largest|fastest|latest|record high)/i.test(facts.join(" "));
  const answer = [...new Set([...facts,...figures])];
  if (!answer.length && card.subtitle) answer.push(card.subtitle);
  return (
    <article className={onAir ? "stage-fact stage-fact-live" : "stage-fact"} data-collapsed={collapsed}>
      <h3>{question}</h3>
      {!collapsed && <>
        {imageVisible && <img className="stage-fact-image" src={image.url} alt={image.alt || card.title}
          referrerPolicy="no-referrer" draggable={false} onError={() => setFailed(image.url)} />}
        {image && !imageVisible && <p>Image unavailable.</p>}
        {answer.map((line,i)=><p key={i}>{line}</p>)}
        {onAir && attribution && needsEvidence && <p className="stage-fact-attribution">
          {image && /^https:\/\/developers\.openai\.com\/showcase\/[a-z-]+\/cover\.webp$/.test(image.url)
            ? <a href={image.url.replace("/cover.webp","")} target="_blank" rel="noopener noreferrer" onPointerDown={e=>e.stopPropagation()}>{attribution}</a>
            : attribution === "Source: OpenAI model catalog"
              ? <a href="https://developers.openai.com/api/docs/models" target="_blank" rel="noopener noreferrer" onPointerDown={e=>e.stopPropagation()}>{attribution}</a>
              : attribution}
        </p>}
      </>}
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
        editable ? (prompt || card.title) + ". Arrow keys move, plus expands, minus minimizes, Delete removes." : undefined
      }
      style={{ width, maxHeight:area.height > 1 ? area.height : undefined, left: placement.x * freeX, top: placement.y * freeY }}
      onPointerDown={(e) => {
        if (!editable || e.button !== 0) return;
        const target = (e.target as Element).closest<HTMLElement>(".stage-fact-live,.vault-answer-compact");
        if (e.pointerType === "touch" && target && target.scrollHeight > target.clientHeight &&
          !(e.target as Element).closest("h3")) return;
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
        if ((e.key === "Delete" || e.key === "Escape") && onDismiss) {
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
      <span className="card-glints" aria-hidden="true"><i/><i/></span>
      {editable && onUpdate && <div className="room-card-actions" onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
        {onDismiss && <button type="button" aria-label="Dismiss card" onClick={onDismiss}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 4h12M6 4V2h4v2M4 5l1 9h6l1-9"/></svg></button>}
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
