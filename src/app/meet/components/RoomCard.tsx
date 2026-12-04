import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { GripHorizontal, PanelLeft, PanelRight, X, Minus, Maximize2, Minimize2, Scaling } from "lucide-react";
import type { CardBlock, CardSpec } from "@stash/card-spec";
import { baseCardWidth, bound, boundScale, displayCardSize, type CardUpdate } from "../lib/card-layout";
export { bound, type RoomPlacement } from "../lib/card-layout";

function Content({ block }: { block: CardBlock }) {
  switch (block.kind) {
    case "image":
      return <CardImage url={block.url} alt={block.alt ?? ""} />;
    case "metric_row":
      return (
        <div className="rc-metrics">
          {block.items.map((item) => (
            <div key={item.label}>
              <small>{item.label}</small>
              <strong>{item.value}</strong>
              {item.delta && <span>{item.delta.value}</span>}
            </div>
          ))}
        </div>
      );
    case "text":
      return (
        <>
          {block.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </>
      );
    case "bullets":
      return (
        <ul>
          {block.items.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      );
    case "status_list":
      return (
        <ul className="rc-status">
          {block.rows.map((p, i) => (
            <li key={i} data-state={p.state}>
              {p.text}
            </li>
          ))}
        </ul>
      );
    case "avatar_grid":
      return (
        <div className="rc-people">
          {block.people.map((p, i) => (
            <span key={i} title={p.name}>
              {p.initials}
            </span>
          ))}
        </div>
      );
    case "bar_chart": {
      const max = Math.max(...block.series.map((p) => p.value), 1);
      return (
        <div className="rc-bars">
          {block.series.map((p, i) => (
            <div key={i}>
              <span>{p.label}</span>
              <i style={{ width: Math.max(0, p.value / max) * 100 + "%" }} />
              <b>
                {p.value}
                {block.unit}
              </b>
            </div>
          ))}
        </div>
      );
    }
    case "line_chart": {
      const low = Math.min(...block.series.map((p) => p.value)),
        high = Math.max(...block.series.map((p) => p.value)),
        range = high - low || 1;
      return (
        <figure className="rc-chart">
          <svg
            viewBox="0 0 260 75"
            role="img"
            aria-label={block.series.map((p) => p.label + ": " + p.value).join(", ")}
          >
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              points={block.series
                .map(
                  (p, i) =>
                    (i / (block.series.length - 1)) * 250 + 5 + "," + (68 - ((p.value - low) / range) * 60),
                )
                .join(" ")}
            />
          </svg>
          <figcaption>
            {block.series[0].label}
            <span>{block.series.at(-1)?.label}</span>
          </figcaption>
        </figure>
      );
    }
  }
}
function CardImage({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return failed ? null : <img className="rc-image" src={url} alt={alt} onError={() => setFailed(true)} />;
}

export function RoomCard({
  card,
  handle,
  actions,
  collapsed = false,
}: {
  card: CardSpec;
  handle?: ReactNode;
  actions?: ReactNode;
  collapsed?: boolean;
}) {
  return (
    <article className="room-card">
      {handle}
      <div className="rc-heading">
        <span className="rc-eyebrow">Stash Live</span>
        <h3>{card.title}</h3>
        {!collapsed && card.subtitle && <p>{card.subtitle}</p>}
      </div>
      {!collapsed && (
        <div className="rc-content">
          {card.blocks.map((b, i) => (
            <Content key={i} block={b} />
          ))}
        </div>
      )}
      {actions}
    </article>
  );
}

export function MovableRoomCard({
  card,
  editable,
  onUpdate,
  onDismiss,
  override,
}: {
  card: CardSpec;
  editable: boolean;
  onUpdate?: (patch: CardUpdate) => void;
  onDismiss?: () => void;
  override?: CardUpdate | null;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<CardUpdate | null>(null),
    [area, setArea] = useState({ width: 1, height: 1 }),
    [height, setHeight] = useState(1);
  const resolved = { ...card, ...draft, ...override };
  const position = resolved.roomPlacement ?? { x: resolved.position === "left" ? 0 : 1, y: 0.24 };
  const size = displayCardSize(resolved, area.width, area.height);
  const current = useRef<CardUpdate>({});
  current.current = {
    roomPlacement: position,
    roomScale: resolved.roomScale ?? 1,
    roomPresentation: resolved.roomPresentation ?? "normal",
  };
  const drag = useRef<{
    id: number;
    mode: "move" | "resize";
    x: number;
    y: number;
    origin: CardUpdate;
    width: number;
    height: number;
  } | null>(null);
  useEffect(
    () => setDraft(null),
    [card.id, card.roomPlacement?.x, card.roomPlacement?.y, card.roomScale, card.roomPresentation],
  );
  useEffect(() => {
    const el = node.current,
      parent = el?.parentElement;
    if (!el || !parent) return;
    const observer = new ResizeObserver(() => {
      setArea({ width: parent.clientWidth, height: parent.clientHeight });
      setHeight(el.offsetHeight);
    });
    observer.observe(el);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  function begin(e: PointerEvent<HTMLButtonElement>, mode: "move" | "resize") {
    if (e.button !== 0 || drag.current) return;
    e.preventDefault();
    drag.current = {
      id: e.pointerId,
      mode,
      x: e.clientX,
      y: e.clientY,
      origin: current.current,
      width: size.width,
      height,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.mode === "move")
      setDraft({
        roomPlacement: {
          x: bound((d.origin.roomPlacement?.x ?? 0) + (e.clientX - d.x) / Math.max(1, area.width - d.width)),
          y: bound(
            (d.origin.roomPlacement?.y ?? 0) + (e.clientY - d.y) / Math.max(1, area.height - d.height),
          ),
        },
      });
    else
      setDraft({
        roomScale: boundScale(
          (d.width + (e.clientX - d.x) + (e.clientY - d.y) * 0.6) / baseCardWidth(area.width),
        ),
        roomPresentation: "normal",
      });
  }
  function finish(e: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    if (e.type === "pointercancel") {
      setDraft(null);
      return;
    }
    onUpdate?.(current.current);
  }
  function keys(e: KeyboardEvent<HTMLButtonElement>, resize = false) {
    const delta: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };
    if (!delta[e.key]) return;
    e.preventDefault();
    if (resize)
      onUpdate?.({
        roomScale: boundScale((resolved.roomScale ?? 1) + delta[e.key] * 0.08),
        roomPresentation: "normal",
      });
    else
      onUpdate?.({
        roomPlacement: {
          x: bound(position.x + (e.key === "ArrowLeft" ? -0.04 : e.key === "ArrowRight" ? 0.04 : 0)),
          y: bound(position.y + (e.key === "ArrowUp" ? -0.04 : e.key === "ArrowDown" ? 0.04 : 0)),
        },
      });
  }
  const presentation = resolved.roomPresentation ?? "normal";
  const minimized = presentation === "minimized";
  return (
    <div
      className="room-card-position"
      ref={node}
      data-card-id={card.id}
      data-presentation={presentation}
      data-scale={resolved.roomScale ?? 1}
      style={{
        width: size.width,
        height: size.height,
        left: position.x * Math.max(0, area.width - size.width),
        top: position.y * Math.max(0, area.height - height),
      }}
    >
      <RoomCard
        card={card}
        collapsed={minimized}
        handle={
          <div className="rc-tools">
            {editable ? (
              <button
                type="button"
                className="rc-grab"
                aria-label={"Move " + card.title}
                onPointerDown={(e) => begin(e, "move")}
                onPointerMove={move}
                onPointerUp={finish}
                onPointerCancel={finish}
                onKeyDown={(e) => keys(e)}
              >
                <GripHorizontal />
                <span>Move card</span>
              </button>
            ) : (
              <span className="rc-shared-label">Shared with the room</span>
            )}
            {editable && (
              <>
                <button
                  type="button"
                  aria-label="Place card on left"
                  onClick={() => onUpdate?.({ roomPlacement: { x: 0, y: 0.24 } })}
                >
                  <PanelLeft />
                </button>
                <button
                  type="button"
                  aria-label="Place card on right"
                  onClick={() => onUpdate?.({ roomPlacement: { x: 1, y: 0.24 } })}
                >
                  <PanelRight />
                </button>
                <button
                  type="button"
                  aria-label={minimized ? "Restore card" : "Minimize card"}
                  onClick={() => onUpdate?.({ roomPresentation: minimized ? "normal" : "minimized" })}
                >
                  {minimized ? <Maximize2 /> : <Minus />}
                </button>
                <button
                  type="button"
                  aria-label={presentation === "expanded" ? "Restore card size" : "Maximize card"}
                  onClick={() =>
                    onUpdate?.({ roomPresentation: presentation === "expanded" ? "normal" : "expanded" })
                  }
                >
                  {presentation === "expanded" ? <Minimize2 /> : <Maximize2 />}
                </button>
                <button type="button" aria-label="Dismiss shared card" onClick={onDismiss}>
                  <X />
                </button>
              </>
            )}
          </div>
        }
        actions={
          editable &&
          !minimized && (
            <div className="rc-size-row">
              <span>
                {presentation === "expanded"
                  ? "Expanded view"
                  : Math.round((resolved.roomScale ?? 1) * 100) + "% · On stage"}
              </span>
              <button
                type="button"
                aria-label={"Resize " + card.title}
                className="rc-resize"
                onPointerDown={(e) => begin(e, "resize")}
                onPointerMove={move}
                onPointerUp={finish}
                onPointerCancel={finish}
                onKeyDown={(e) => keys(e, true)}
              >
                <Scaling />
              </button>
            </div>
          )
        }
      />
    </div>
  );
}
