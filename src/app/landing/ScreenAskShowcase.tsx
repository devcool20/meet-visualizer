import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Link } from "react-router";
import { ArrowUpRight, MousePointer2, Pause, Play } from "lucide-react";
import { InkHeading } from "./InkHeading";
import { SpringRail } from "../components/SpringRail";
import { useSceneActive } from "./useSceneActive";

type RegionId = "chart" | "table" | "note";

type RectPct = { left: number; top: number; width: number; height: number };

interface RegionSpec {
  id: RegionId;
  label: string;
  box: RectPct;
  cardTitle: string;
  description: string;
}

const REGIONS: RegionSpec[] = [
  {
    id: "chart",
    label: "Revenue chart",
    box: { left: 4, top: 15, width: 51, height: 50 },
    cardTitle: "Q3 Monthly Revenue",
    description:
      "The Q3 Revenue chart displays monthly totals rising steadily from $42k in July to $51k in August and $61k in September, totaling $154,000 (+45% across the quarter). It pairs directly with Q3 financial report.pdf, p. 4.",
  },
  {
    id: "table",
    label: "Margin table",
    box: { left: 57, top: 15, width: 39, height: 50 },
    cardTitle: "Operating Margins",
    description:
      "The Margins panel displays gross margin at 68% (+4 pts QoQ), total Q3 operating loss at $29K, and September cash burn narrowing to -$4K. Q3 financial report.pdf, p. 6 confirms monthly loss dropped from $16k to $4k.",
  },
  {
    id: "note",
    label: "Growth note",
    box: { left: 4, top: 69, width: 92, height: 24 },
    cardTitle: "Enterprise Expansion Note",
    description:
      "The bottom highlight banner displays enterprise seats growing +22% quarter over quarter, with 14 annual renewals closing in October and 118% net revenue retention. Board memo Q3.docx, §3 ties those renewals to $184k ARR.",
  },
];

function overlapArea(a: RectPct, b: RectPct) {
  const x1 = Math.max(a.left, b.left);
  const y1 = Math.max(a.top, b.top);
  const x2 = Math.min(a.left + a.width, b.left + b.width);
  const y2 = Math.min(a.top + a.height, b.top + b.height);
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
}

function SharedSlideContent() {
  return (
    <div className="sa-slide">
      <div className="sa-slide-top">
        <span className="sa-slide-title">Q3 board review</span>
        <span className="sa-slide-tag">Shared screen · 1080p</span>
      </div>

      <div className="sa-slide-grid">
        <div className="sa-widget sa-chart-widget">
          <div className="sa-widget-head">
            <span>Q3 Revenue</span>
            <strong>$154K</strong>
          </div>
          <svg viewBox="0 0 210 92" className="sa-mini-bars" aria-hidden="true">
            <line x1="8" y1="74" x2="202" y2="74" className="sa-axis" />
            <rect x="24" y="34" width="38" height="40" rx="6" className="sa-bar sa-bar-1" />
            <rect x="86" y="23" width="38" height="51" rx="6" className="sa-bar sa-bar-2" />
            <rect x="148" y="10" width="38" height="64" rx="6" className="sa-bar sa-bar-3" />
            <text x="43" y="28" textAnchor="middle">$42k</text>
            <text x="105" y="17" textAnchor="middle">$51k</text>
            <text x="167" y="6" textAnchor="middle" className="sa-bar-hi">$61k</text>
            <text x="43" y="88" textAnchor="middle" className="sa-lbl">Jul</text>
            <text x="105" y="88" textAnchor="middle" className="sa-lbl">Aug</text>
            <text x="167" y="88" textAnchor="middle" className="sa-lbl">Sep</text>
          </svg>
        </div>

        <div className="sa-widget sa-table-widget">
          <div className="sa-widget-head">
            <span>Margins</span>
            <span className="sa-up">+4 pts</span>
          </div>
          <div className="sa-rows">
            <div>
              <span>Gross margin</span>
              <b>68%</b>
            </div>
            <div>
              <span>Op. loss (Q3)</span>
              <b>$29K</b>
            </div>
            <div>
              <span>Sep burn</span>
              <b>-$4K</b>
            </div>
          </div>
        </div>
      </div>

      <div className="sa-banner">
        <strong>Enterprise seats +22%</strong>
        <span>14 annual renewals closing in Oct · NRR 118%</span>
      </div>
    </div>
  );
}

type Beat = "idle" | "arm" | "drag" | "reading" | "answer";
const BEAT_MS: Record<Beat, number> = {
  idle: 1300,
  arm: 650,
  drag: 1100,
  reading: 900,
  answer: 3800,
};

export default function ScreenAskShowcase() {
  const { ref, active } = useSceneActive<HTMLElement>();
  const screenRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const [regionIdx, setRegionIdx] = useState(0);
  const [beat, setBeat] = useState<Beat>("answer");
  const [paused, setPaused] = useState(false);
  const [customBox, setCustomBox] = useState<RectPct | null>(null);
  const [dragging, setDragging] = useState(false);
  const [cardDismissed, setCardDismissed] = useState(false);
  const readingTimer = useRef<number | null>(null);

  const region = REGIONS[regionIdx];
  const running = active && !paused && !dragging;

  useEffect(() => {
    return () => {
      if (readingTimer.current) window.clearTimeout(readingTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      setCardDismissed(false);
      setCustomBox(null);
      if (beat === "idle") setBeat("arm");
      else if (beat === "arm") setBeat("drag");
      else if (beat === "drag") setBeat("reading");
      else if (beat === "reading") setBeat("answer");
      else {
        setRegionIdx(i => (i + 1) % REGIONS.length);
        setBeat("idle");
      }
    }, BEAT_MS[beat]);
    return () => window.clearTimeout(timer);
  }, [running, beat]);

  const activeBox = customBox ?? region.box;
  const armed = beat !== "idle";
  const showCard = (beat === "reading" || beat === "answer") && !cardDismissed;

  const clipInset = `inset(${activeBox.top}% ${100 - activeBox.left - activeBox.width}% ${100 - activeBox.top - activeBox.height}% ${activeBox.left}%)`;

  function toPct(clientX: number, clientY: number) {
    const rect = screenRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(8, Math.min(96, ((clientY - rect.top) / rect.height) * 100)),
    };
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    if (readingTimer.current) window.clearTimeout(readingTimer.current);
    const p = toPct(e.clientX, e.clientY);
    dragStart.current = p;
    setPaused(true);
    setDragging(true);
    setCardDismissed(true);
    setBeat("drag");
    setCustomBox({ left: p.x, top: p.y, width: 1, height: 1 });
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragStart.current) return;
    const p = toPct(e.clientX, e.clientY);
    const s = dragStart.current;
    setCustomBox({
      left: Math.min(s.x, p.x),
      top: Math.min(s.y, p.y),
      width: Math.max(6, Math.abs(p.x - s.x)),
      height: Math.max(8, Math.abs(p.y - s.y)),
    });
  }

  function handlePointerUp() {
    if (!dragStart.current) return;
    dragStart.current = null;
    setDragging(false);
    if (customBox) {
      let bestIdx = 0;
      let bestArea = -1;
      REGIONS.forEach((r, idx) => {
        const area = overlapArea(customBox, r.box);
        if (area > bestArea) {
          bestArea = area;
          bestIdx = idx;
        }
      });
      setRegionIdx(bestIdx);
    }
    setCardDismissed(false);
    setBeat("reading");
    readingTimer.current = window.setTimeout(() => setBeat("answer"), 620);
  }

  function selectRegion(idx: number) {
    if (readingTimer.current) window.clearTimeout(readingTimer.current);
    setRegionIdx(idx);
    setCustomBox(null);
    setCardDismissed(false);
    setPaused(true);
    setBeat("reading");
    readingTimer.current = window.setTimeout(() => setBeat("answer"), 520);
  }

  // Place answer card opposite the lasso so the user always sees both clearly.
  const cardOnRight = activeBox.left < 34;

  return (
    <section
      ref={ref}
      id="screen-ask"
      className="sky-story screen-ask-story"
      aria-label="Screen Ask showcase"
      data-beat={beat}
      data-active={running}
    >
      <div className="screen-ask-copy">
        <InkHeading>
          Point at any part
          <br />
          of the screen.
        </InkHeading>
        <p>
          Hold <kbd className="sa-inline-kbd">Alt</kbd> + <kbd className="sa-inline-kbd">Q</kbd> over a
          shared screen to freeze the frame and draw a rectangle around any chart, table, or note. Orumi
          explains what is visible and cites your vault separately.
        </p>
        <Link to="/meet">
          Try it in a call <ArrowUpRight size={16} />
        </Link>
      </div>

      <div className="sa-frame">
        <div className="demo-bar sa-bar">
          <span className="sa-status" aria-live="polite">
            <b data-hot={beat === "arm" || beat === "drag" || beat === "reading"} aria-hidden="true" />
            {beat === "idle"
              ? "Shared screen active"
              : beat === "arm"
                ? "Frame frozen · Drag region"
                : beat === "drag"
                  ? dragging
                    ? "Release to ask"
                    : "Selecting region…"
                  : beat === "reading"
                    ? "Reading cropped region…"
                    : "Answer ready"}
          </span>
          <span className="sa-hotkey" data-pressed={beat === "arm" || beat === "drag"}>
            <kbd>Alt</kbd>+<kbd>Q</kbd>
          </span>
        </div>

        <div className="sa-viewport">
          <div
            ref={screenRef}
            className="sa-screen-area"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            role="application"
            aria-label="Interactive Screen Ask preview. Drag to draw a selection rectangle."
          >
            {/* Base dimmable screen layer */}
            <div className="sa-base-layer">
              <SharedSlideContent />
            </div>

            {/* Exact ScreenAsk dimming veil: rgba(19, 13, 29, .42) */}
            <div className="sa-dim-veil" data-armed={armed} aria-hidden="true" />

            {/* Razor-sharp un-dimmed cutout matching the exact lasso box */}
            {armed && (
              <div className="sa-cutout-layer" style={{ clipPath: clipInset }} aria-hidden="true">
                <SharedSlideContent />
              </div>
            )}

            {/* Violet glowing lasso rectangle matching ScreenAsk.tsx */}
            {armed && (
              <div
                className="sa-lasso"
                data-reading={beat === "reading"}
                data-drag={beat === "drag" && !dragging}
                style={{
                  left: `${activeBox.left}%`,
                  top: `${activeBox.top}%`,
                  width: `${activeBox.width}%`,
                  height: `${activeBox.height}%`,
                }}
                aria-hidden="true"
              >
                <i className="sa-corner tl" />
                <i className="sa-corner tr" />
                <i className="sa-corner bl" />
                <i className="sa-corner br" />
                {beat === "reading" && <div className="sa-scan-beam" />}
                {activeBox.height >= 18 && (
                  <span className="sa-lasso-tag">
                    {beat === "reading" ? "Reading…" : region.label}
                  </span>
                )}
              </div>
            )}

            {/* Animated demonstration pointer cursor during auto-drag */}
            {beat === "drag" && !dragging && (
              <div
                className="sa-cursor"
                style={{
                  left: `${activeBox.left + activeBox.width}%`,
                  top: `${activeBox.top + activeBox.height}%`,
                }}
                aria-hidden="true"
              >
                <MousePointer2 size={18} />
              </div>
            )}
          </div>

          {/* Exact real ScreenAsk card: clean rounded surface, violet title, single concise paragraph */}
          {showCard && (
            <div
              className="sa-card-anchor"
              data-side={cardOnRight ? "right" : "left"}
              role="region"
              aria-live="polite"
              aria-label="Screen Ask explanation"
            >
              <article className="sa-real-card" data-pending={beat === "reading"}>
                {beat === "reading" ? (
                  <div className="sa-skeleton" aria-label="Reading the shared screen">
                    <span />
                    <span />
                    <span />
                  </div>
                ) : (
                  <>
                    <h3>{region.cardTitle}</h3>
                    <p>{region.description}</p>
                  </>
                )}
              </article>
            </div>
          )}
        </div>

        <div className="demo-bottom sa-controls">
          <div role="group" aria-label="Select shared screen area">
            <SpringRail />
            {REGIONS.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={regionIdx === idx && !customBox}
                onClick={() => selectRegion(idx)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setPaused(p => !p);
              if (paused) {
                setCustomBox(null);
                setCardDismissed(false);
              }
            }}
            aria-label={paused ? "Resume Screen Ask demo" : "Pause Screen Ask demo"}
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
            {paused ? "Play" : "Pause"}
          </button>
        </div>
      </div>
    </section>
  );
}
