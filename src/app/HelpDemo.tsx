import { useState } from "react";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  RotateCcw,
  FileText,
  Check,
  ArrowRight,
} from "lucide-react";
import { DemoPortrait } from "./landing/DemoPortrait";

function PracticeRoom() {
  const [mic, setMic] = useState(false);
  const [camera, setCamera] = useState(true);
  const [joined, setJoined] = useState(false);
  return (
    <div className="guide-room">
      <div className="guide-view">
        {camera ? <DemoPortrait /> : <b>M</b>}
        <span>Mira · You</span>
      </div>
      {joined && (
        <div className="guide-view">
          <DemoPortrait person={1} />
          <span>Jamie</span>
        </div>
      )}
      <div className="guide-dock">
        <button
          aria-label="Practice microphone"
          aria-pressed={mic}
          onClick={() => setMic(!mic)}
        >
          {mic ? <Mic /> : <MicOff />}
        </button>
        <button
          aria-label="Practice camera"
          aria-pressed={camera}
          onClick={() => setCamera(!camera)}
        >
          {camera ? <Video /> : <VideoOff />}
        </button>
        <button onClick={() => setJoined(!joined)}>
          {joined ? "Leave" : "Join meeting"}
        </button>
      </div>
    </div>
  );
}

function PracticeImport({ drive }: { drive: boolean }) {
  const [files, select] = useState(["Q3 report.pdf"]);
  const [done, apply] = useState(false);
  return (
    <>
      <strong>{drive ? "Google Drive → Sales vault" : "Sales vault"}</strong>
      {["Q3 report.pdf", "Sales.xlsx"].map((file) => (
        <label key={file} hidden={done && !files.includes(file)}>
          <FileText size={18} />
          {file}
          {done ? (
            <span>
              <Check size={16} /> Ready
            </span>
          ) : (
            <input
              type="checkbox"
              checked={files.includes(file)}
              onChange={() =>
                select(
                  files.includes(file)
                    ? files.filter((f) => f !== file)
                    : [...files, file],
                )
              }
            />
          )}
        </label>
      ))}
      <button disabled={!files.length} onClick={() => apply(!done)}>
        {done
          ? "Choose again"
          : (drive ? "Apply selection" : "Upload documents") +
            " (" +
            files.length +
            ")"}
      </button>
    </>
  );
}

const examples = {
  cards: ["Ask vault", "Graph Q3 revenue", "Which month grew fastest?"],
  context: [
    "Live context · Mentioned metrics",
    "Q3 revenue",
    "September revenue",
  ],
};

function PracticeChart({ topic }: { topic: keyof typeof examples }) {
  const [selected, choose] = useState(0);
  const [heading, ...options] = examples[topic];
  const [tracking, track] = useState(false);
  if (topic === "context" && !tracking)
    return (
      <>
        <strong>Jamie asks “How was September revenue?”</strong>
        <button onClick={() => track(true)}>Turn context on</button>
      </>
    );
  const values = [42, 51, 61];
  return (
    <>
      <strong>{heading}</strong>
      <div>
        {options.map((label, i) => (
          <button
            key={label}
            aria-pressed={selected === i}
            onClick={() => choose(i)}
          >
            {label}
          </button>
        ))}
      </div>
      <section aria-live="polite">
        {values.map((v, i) => (
          <div className="guide-bar" key={i}>
            {["Jul", "Aug", "Sep"][i]}
            <i style={{ width: (v / Math.max(...values)) * 100 + "%" }} />${v}k
          </div>
        ))}
        {!selected
          ? "Revenue totaled $154k in Q3."
          : topic === "cards"
            ? "August grew fastest by percentage, up 21.4% from July."
            : "September led the quarter at $61k."}
      </section>
    </>
  );
}

function PracticeScreen() {
  const [area, select] = useState<number>();
  const [held, hold] = useState(false);
  const [target, point] = useState(0);
  const rows = ["Revenue · $42k → $61k", "Operating loss · $16k → $4k"];
  return (
    <>
      <strong>Q3 report · July to September</strong>
      <p>
        Click a row or focus the report and hold Alt + Q over a row. Release Q
        to explain it.
      </p>
      <div
        className="guide-report"
        onKeyDown={(e) => {
          if (e.altKey && e.code === "KeyQ") {
            e.preventDefault();
            hold(true);
          }
          if (e.key === "Escape") hold(false);
        }}
        onKeyUp={(e) => {
          if (held && e.code === "KeyQ") {
            select(target);
            hold(false);
          }
        }}
        onBlur={() => hold(false)}
      >
        {rows.map((row, i) => (
          <button
            key={row}
            onFocus={() => point(i)}
            onPointerEnter={() => point(i)}
            aria-pressed={(held ? target : area) === i}
            onClick={() => select(i)}
          >
            {row}
          </button>
        ))}
      </div>
      <section aria-live="polite">
        {held
          ? "Selecting " + rows[target]
          : area === 0
            ? "Revenue grew by $19k, about 45%."
            : area === 1
              ? "Operating loss fell by $12k, a 75% reduction."
              : "Select a row to see its answer card."}
      </section>
    </>
  );
}

function PracticeDrawing() {
  const [points, setPoints] = useState("");
  return (
    <>
      <strong>Draw a shape on the pad</strong>
      <svg
        className="guide-pad"
        viewBox="0 0 400 140"
        preserveAspectRatio="none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const r = e.currentTarget.getBoundingClientRect();
          const move =
            " M" +
            ((e.clientX - r.left) * 400) / r.width +
            " " +
            ((e.clientY - r.top) * 140) / r.height;
          setPoints((p) => p + move);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const r = e.currentTarget.getBoundingClientRect();
          const line =
            " L" +
            ((e.clientX - r.left) * 400) / r.width +
            " " +
            ((e.clientY - r.top) * 140) / r.height;
          setPoints((p) => p + line);
        }}
      >
        <path
          d={points}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div>
        <button
          onClick={() => setPoints("M140 70L170 16H230L260 70L230 124H170Z")}
        >
          Draw a hexagon
        </button>
        <button onClick={() => setPoints("")}>
          <RotateCcw size={16} /> Clear
        </button>
      </div>
    </>
  );
}

function PracticeSave() {
  const [step, set] = useState(0);
  return (
    <>
      <strong>
        {
          [
            "Quarterly review · 02:18",
            "The meeting has ended.",
            "Saved · Sales vault",
          ][step]
        }
      </strong>
      <section>
        {
          [
            "Mira asked “What was Q3 revenue?”",
            "Your draft is temporary. Save it before leaving.",
            "00:42 · Mira · What was Q3 revenue?",
          ][step]
        }
        {step === 2 && <p>Q3 revenue totaled $154k.</p>}
      </section>
      <button onClick={() => set((step + 1) % 3)}>
        {["End meeting", "Save meeting", "Try again"][step]}{" "}
        <ArrowRight size={16} />
      </button>
    </>
  );
}

export function HelpDemo({ topic }: { topic: string }) {
  const demo =
    topic === "getting-started" ? (
      <PracticeRoom />
    ) : topic === "vaults" || topic === "integrations" ? (
      <PracticeImport drive={topic === "integrations"} />
    ) : topic === "screen" ? (
      <PracticeScreen />
    ) : topic === "cards" || topic === "context" ? (
      <PracticeChart topic={topic} />
    ) : topic === "drawing" ? (
      <PracticeDrawing />
    ) : topic === "saved" ? (
      <PracticeSave />
    ) : null;
  if (!demo) return null;
  return (
    <figure className="guide-practice">
      <figcaption>
        {topic === "getting-started"
          ? "Try the controls. Your real camera and mic stay off."
          : "Try it here with sample data."}
      </figcaption>
      <div className="guide-sample">{demo}</div>
    </figure>
  );
}
