import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { CardSpec, VaultChartType } from "@stash/card-spec";
import {
  bound,
  clampCardScale,
  responsiveCardMaxHeight,
  responsiveCardWidth,
  stepCardScaleDown,
  stepCardScaleUp,
  type CardUpdate,
  type RoomPlacement,
} from "../lib/card-layout";
import { cleanQuestionEcho } from "@stash/meeting-spec";
import "./room-card.css";

function profileFacts(lines: string[], subject: string) {
  const points = lines.flatMap(line => {
    let text = line.trim().replace(/^[•*-]\s*/, "").replace(/\.$/, "");
    if (text.toLowerCase().startsWith(subject.toLowerCase() + " ") && /^\s+(is|was)\s/i.test(text.slice(subject.length))) {
      text = text.slice(subject.length).replace(/^\s+(?:is|was)\s+(?:an?\s+)?/i, "").trim();
    }
    return text.replace(/^born on /i, "Born ")
      .split(/\s+(?:best known for|known for|who plays|and plays)\s+/i)
      .map(part => part.replace(/^(\S+) international (cricketer|footballer|player)$/i, "$1 $2"))
      .map(part => part.charAt(0).toUpperCase() + part.slice(1));
  }).filter(Boolean);
  return [...new Set(points)];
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
  const question = cleanQuestionEcho(prompt?.trim() || card.title);
  const isConversation = card.kindHint === 'conversation';
  const heading = isConversation ? (card.title || 'Orumi') : question;
  const subject = /\b(?:the|of|current|at)\b/i.test(question) ? undefined : question.match(/^who(?: is| was|'s)\s+([^?]+?)\s*[?.]?$/i)?.[1];
  const source = card.blocks.flatMap(b => b.kind === "status_list" ? b.rows : [])
    .find(row => /^source:/i.test(row.text));
  const attribution = isConversation ? undefined : source?.text;
  const normText = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const qNorm = normText(question);
  const facts = card.blocks.flatMap(b => b.kind === "text" ? b.paragraphs :
    b.kind === "bullets" ? b.items : b.kind === "status_list" ? b.rows.map(row => row.text)
      .filter(t => !/^(source:|unverified|calculated in|clarification needed)/i.test(t)) : [])
    .filter(t => normText(t) !== qNorm);
  const figures = card.blocks.flatMap(b => b.kind === "metric_row" ? b.items.map(item=>item.value+" "+item.label)
    : b.kind === "bar_chart" || b.kind === "line_chart" ? b.series.map(p=>p.label+" "+p.value+(b.unit??"")) : []);
  const needsEvidence = !isConversation && (!!source?.sourceUrl || figures.length > 0 || /(?:\d|percent|released|launched|founded|according to|flagship|first ever|largest|fastest|latest|record high)/i.test(facts.join(" ")));
  const answer = [...new Set([...facts,...figures])];
  if (!answer.length && card.subtitle) answer.push(card.subtitle);
  const points = subject ? profileFacts(answer, subject) : answer;
  return (
    <article className={onAir ? "stage-fact stage-fact-live" : "stage-fact"} data-collapsed={collapsed}>
      <h3>{heading}</h3>
      <div className="card-collapse-body" aria-hidden={collapsed}><div>
        {imageVisible && <img className="stage-fact-image" src={image.url} alt={image.alt || card.title}
          referrerPolicy="no-referrer" draggable={false} onError={() => setFailed(image.url)} />}
        {image && !imageVisible && <p>Image unavailable.</p>}
        {points.length > 0 && (subject
          ? <ul className="stage-answer">{points.map(line => <li key={line}><span>{line}</span></li>)}</ul>
          : <div className="stage-answer">{points.map(line => <p key={line}>{line}</p>)}</div>)}
        {onAir && attribution && needsEvidence && <p className="stage-fact-attribution">
          {source?.sourceUrl
            ? <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer" onPointerDown={e=>e.stopPropagation()}>{attribution}</a>
            : image && /^https:\/\/developers\.openai\.com\/showcase\/[a-z-]+\/cover\.webp$/.test(image.url)
            ? <a href={image.url.replace("/cover.webp","")} target="_blank" rel="noopener noreferrer" onPointerDown={e=>e.stopPropagation()}>{attribution}</a>
            : attribution === "Source: OpenAI model catalog"
              ? <a href="https://developers.openai.com/api/docs/models" target="_blank" rel="noopener noreferrer" onPointerDown={e=>e.stopPropagation()}>{attribution}</a>
              : attribution}
        </p>}
      </div></div>
    </article>
  );
}

export function MovableRoomCard({
  card,
  editable,
  paired,
  grabbed,
  onDismiss,
  prompt,
  onUpdate,
  override,
  renderContent,
  fixedAnswerAnchor,
  chartType,
}: {
  card: CardSpec;
  editable: boolean;
  paired?: boolean;
  grabbed?: boolean;
  onDismiss?: () => void;
  prompt?: string;
  onUpdate?: (patch: CardUpdate) => void;
  override?: CardUpdate | null;
  renderContent?: (collapsed: boolean) => ReactNode;
  fixedAnswerAnchor?: boolean;
  chartType?: VaultChartType;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<RoomPlacement | null>(null);
  const [area, setArea] = useState({ width: 1, height: 1, cardHeight: 0 });
  const resolved = { ...card, ...override };
  const isMinimized = resolved.roomPresentation === "minimized";
  const currentScale = clampCardScale(
    resolved.roomPresentation === "expanded" ? Math.max(1.14, resolved.roomScale ?? 1) : (resolved.roomScale ?? 1),
  );
  const lastMinusRef = useRef<{ at: number; prevScale: number }>({ at: 0, prevScale: 1 });
  const placement = draft ??
    resolved.roomPlacement ?? {
      x: resolved.position === "left" ? 0 : 1,
      y: area.width < 520 ? 0.02 : 0.24,
    };
  const chart = paired || !!chartType || resolved.blocks.some(b => b.kind === "bar_chart" || b.kind === "line_chart");
  const width = responsiveCardWidth(resolved, area.width, area.height, chart, Boolean(paired), chartType);
  const maxHeight = isMinimized ? (area.height > 1 ? area.height : undefined) : responsiveCardMaxHeight(area.width, area.height, chart);
  const freeX = Math.max(0, area.width - width),
    freeY = Math.max(0, area.height - area.cardHeight);
  const answerAnchor = fixedAnswerAnchor && !draft && placement.x === .03 && placement.y === .24;
  const anchorY = answerAnchor && area.width < 520 ? 0.02 : placement.y;
  const handleDecreaseSize = (clickDetail = 1) => {
    if (isMinimized) {
      onUpdate?.({ roomPresentation: "normal", roomScale: currentScale });
      return;
    }
    if (clickDetail >= 2) return;
    const now = Date.now();
    lastMinusRef.current = { at: now, prevScale: currentScale };
    const next = stepCardScaleDown(currentScale);
    if (next === null) {
      onUpdate?.({ roomPresentation: "minimized", roomScale: currentScale });
    } else {
      onUpdate?.({ roomPresentation: "normal", roomScale: next });
    }
  };
  const handleQuickMinimize = () => {
    if (isMinimized) {
      onUpdate?.({ roomPresentation: "normal", roomScale: currentScale });
      return;
    }
    // Preserve the scale from before the first click of a double-click so restoring keeps the user's size.
    const keepScale = Date.now() - lastMinusRef.current.at < 600 ? lastMinusRef.current.prevScale : currentScale;
    lastMinusRef.current.at = 0;
    onUpdate?.({ roomPresentation: "minimized", roomScale: keepScale });
  };
  const handleIncreaseSize = () => {
    if (isMinimized) {
      onUpdate?.({ roomPresentation: "normal", roomScale: currentScale });
      return;
    }
    onUpdate?.({ roomPresentation: "normal", roomScale: stepCardScaleUp(currentScale) });
  };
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
      data-dragging={draft !== null || undefined}
      data-presentation={resolved.roomPresentation ?? "normal"}
      tabIndex={editable ? 0 : undefined}
      aria-label={
        editable ? (prompt || card.title) + ". Arrow keys move, plus increases size, minus decreases size, Shift+minus minimizes, Delete removes." : undefined
      }
      style={{ width, maxHeight,
        left: Math.max(0, Math.min(freeX, answerAnchor ? placement.x * area.width : placement.x * freeX)),
        top: Math.max(0, Math.min(freeY, answerAnchor ? anchorY * area.height : placement.y * freeY)) }}
      onBlur={e => { delete e.currentTarget.dataset.pointerFocus; }}
      onPointerDown={(e) => {
        if (!editable || e.button !== 0) return;
        const target = (e.target as Element).closest<HTMLElement>(".vault-answer-scroll, .chart-insight");
        if (e.pointerType === "touch" && target && target.scrollHeight > target.clientHeight &&
          !(e.target as Element).closest("h3")) return;
        e.preventDefault();
        e.currentTarget.dataset.pointerFocus = "true";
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

      onKeyDown={(e) => {
        delete e.currentTarget.dataset.pointerFocus;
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
        if (e.key === "_") {
          e.preventDefault();
          onUpdate?.({ roomPresentation: isMinimized ? "normal" : "minimized", roomScale: currentScale });
          return;
        }
        if (["+", "=", "-"].includes(e.key)) {
          e.preventDefault();
          if (e.key === "-") handleDecreaseSize();
          else handleIncreaseSize();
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
        {onDismiss && <button type="button" aria-label="Dismiss card" title="Dismiss card" onClick={onDismiss}><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 4h12M6 4V2h4v2M4 5l1 9h6l1-9"/></svg></button>}
        <button type="button" aria-label={isMinimized ? "Restore card" : "Minimize card"} title={isMinimized ? "Restore card" : "Minimize to title"}
          onClick={() => onUpdate({ roomPresentation: isMinimized ? "normal" : "minimized", roomScale: currentScale })}>
          {isMinimized
            ? <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="2" y="5" width="9" height="9" rx="1"/><path d="M5 5V2h9v9h-3"/></svg>
            : <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 6l4 4 4-4"/></svg>}
        </button>
        {!isMinimized && <button type="button" aria-label="Decrease card size" title="Smaller (double-click to minimize)"
          onClick={e => handleDecreaseSize(e.detail)} onDoubleClick={handleQuickMinimize}>−</button>}
        <button type="button" aria-label={isMinimized ? "Restore and expand card" : "Increase card size"} title="Larger"
          onClick={handleIncreaseSize}>+</button>
      </div>}
      {renderContent ? renderContent(isMinimized) : <RoomCard
        card={card}
        onAir
        prompt={prompt}
        collapsed={isMinimized}
      />}
    </div>
  );
}
