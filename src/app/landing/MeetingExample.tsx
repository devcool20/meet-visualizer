import { useEffect, useState } from "react";
import { Link } from "react-router";
import { BookOpen, Hand, MessageSquare, Mic, Sparkles, Users } from "@/app/components/InkIcons";
import { ArrowRight, ArrowLeft, ArrowUpRight, Check, MonitorUp, Pause, Play, Radio } from "lucide-react";
import IdeaGarden from "./IdeaGarden";
import { RoomCard } from "../meet/components/RoomCard";
import { DemoPortrait } from "./DemoPortrait";
import { useSceneActive } from "./useSceneActive";
import type { CardSpec } from "@stash/card-spec";
import "../meet/meeting-room.css";

const moments = [
  {
    name: "A question",
    speech: "Can we check the prototype build window?",
    title: "The conversation starts here.",
    detail: "Mira asks for a detail from the build brief.",
    next: "Find the answer",
  },
  {
    name: "Find the source",
    speech: "The revised brief says nine days, including the fit check.",
    title: "A useful answer has a source.",
    detail: "The relevant passage opens beside the speaker.",
    next: "Put it in the room",
  },
  {
    name: "Share a card",
    speech: "Let's keep that beside us while we plan the next review.",
    title: "The answer joins the conversation.",
    detail: "One clear card stays beside the presenter.",
    next: "Move it with a pinch",
  },
  {
    name: "Place it",
    speech: "I'll put this on the left so everyone can see the drawing.",
    title: "Make room with your fingers.",
    detail: "Pinch, move and release. The card lands on the shared stage.",
    next: "Show the sketch",
  },
  {
    name: "Draw together",
    speech: "This is the profile I had in mind. Give that outline a little depth.",
    title: "An idea takes shape.",
    detail: "A drawn outline becomes a solid, ready to turn and discuss.",
    next: "Replay the tour",
  },
];
const answer: CardSpec = {
  v: 1,
  id: "tour-build",
  revision: 1,
  title: "Prototype build window",
  subtitle: "Build brief · Section 3",
  blocks: [
    { kind: "metric_row", items: [{ label: "Fabrication + fit check", value: "9 days", emphasis: true }] },
    { kind: "text", paragraphs: ["Five days shorter than the first estimate."] },
  ],
};

export default function MeetingExample() {
  const [step, setStep] = useState(0),
    [playing, setPlaying] = useState(false),
    [popover, setPopover] = useState<"source" | "people" | "chat" | null>(null);
  const { ref, active, visible } = useSceneActive<HTMLElement>();
  const moment = moments[step];
  useEffect(() => {
    if (!playing || !visible) return;
    const timer = setTimeout(() => {
      if (step === 4) setPlaying(false);
      else setStep(step + 1);
      setPopover(null);
    }, 5500);
    return () => clearTimeout(timer);
  }, [playing, visible, step]);
  function go(next: number) {
    setStep((next + moments.length) % moments.length);
    setPopover(null);
  }
  return (
    <section ref={ref} className="sr-section sr-wrap" id="demo" aria-labelledby="demo-title">
      <div className="sr-section-heading">
        <div>
          <p className="sr-label">
            <Radio /> Product tour
          </p>
          <h2 id="demo-title">Inside a meeting.</h2>
        </div>
        <p>
          Follow Mira from a question about timing to the exact line in the brief, then share the answer with the room.
        </p>
      </div>
      <IdeaGarden delivered={step >= 2}>
        <div className="product-tour meeting-room" data-step={step} data-active={active}>
          <header className="tour-header">
            <span>
              <span className="sr-led" /> Product review
            </span>
            <span>Guided product demo</span>
            <Link to="/meet">
              Open a real room <ArrowUpRight />
            </Link>
          </header>
          <div className="tour-workspace">
            <div className="tour-cameras">
              <div className="tour-stage">
                <DemoPortrait />
                <span className="tour-speaker">
                  <Mic /> Mira Shah <i>Presenter</i>
                  <b className="tour-voice-bars">
                    <i />
                    <i />
                    <i />
                  </b>
                </span>
                {step >= 2 && step < 4 && (
                  <div key={step} className={"tour-card tour-card-" + step}>
                    <RoomCard card={answer} />
                  </div>
                )}
                {step === 1 && (
                  <div className="tour-found">
                    <BookOpen />
                    <span>Found in your meeting material</span>
                    <strong>Build brief · §3</strong>
                  </div>
                )}
                {step === 3 && (
                  <div className="tour-gesture" aria-hidden="true">
                    <Hand />
                    <span>Pinch · move · release</span>
                  </div>
                )}
                {step === 4 && (
                  <div className="tour-drawing">
                    <span>Sketch → solid</span>
                    <svg
                      viewBox="0 0 220 170"
                      aria-label="A drawn triangular profile becoming an extruded solid"
                      role="img"
                    >
                      <path
                        className="tour-outline"
                        d="M30 125 90 30 143 120Z"
                        fill="none"
                        stroke="#746786"
                        strokeWidth="2"
                        strokeDasharray="4 4"
                      />
                      <g className="tour-solid">
                        <path d="m75 122 60-95 40 27-60 95z" fill="#b2ceb7" />
                        <path d="m115 149 60-95 30 91z" fill="#8fae99" />
                        <path d="m75 122 40 27 90-4-45-31z" fill="#668b79" />
                        <path d="m75 122 60-95 40 27 30 91-90 4Z" fill="none" stroke="#496b58" />
                      </g>
                    </svg>
                    <small>Sketchpad preview · Profile study</small>
                  </div>
                )}
                <div className="tour-transcript" key={step}>
                  <span>Mira</span>
                  <p>“{moment.speech}”</p>
                </div>
              </div>
              <div className="tour-filmstrip">
                {[1, 2].map((p) => (
                  <div key={p}>
                    <DemoPortrait person={p} />
                    <span>
                      {p === 1 ? "Jamie Lee" : "Alex Rivera"}
                      <Mic />
                    </span>
                  </div>
                ))}
                <div className="tour-self">
                  <span>YO</span>
                  <small>You</small>
                </div>
              </div>
            </div>
            <aside className="tour-tray" aria-label="Demo meeting context">
              <h3>
                {step === 4 ? "Sketchpad preview" : "Your Stash"}
                <Sparkles />
              </h3>
              <p className="tour-tray-label">
                {step === 0
                  ? "Listening for the question"
                  : step === 1
                    ? "Source found"
                    : step === 4
                      ? "Working together"
                      : "On the shared stage"}
              </p>
              <div className="tour-source-sheet">
                <span>MEETING MATERIAL</span>
                <BookOpen />
                <h4>Build brief</h4>
                <p data-highlight={step >= 1}>
                  Allow nine days for fabrication, down from fourteen in the first plan.
                </p>
                <small>Section 3 · Production</small>
              </div>
              <div className="tour-event">
                <Check />
                <p>
                  {step === 0
                    ? "Meeting material is ready."
                    : step === 1
                      ? "The relevant passage is in view."
                      : step === 2
                        ? "Build window shared with the room."
                        : step === 3
                          ? "Card placed on the left."
                          : "Profile opened in the sketchpad preview."}
                </p>
              </div>
            </aside>
          </div>
          <div className="tour-toolbar">
            <span>
              Design review <small>4 participants · Demo</small>
            </span>
            <div>
              <button aria-label="Show the question step" onClick={() => go(0)}>
                <Mic />
              </button>
              <button aria-label="Show shared card step" onClick={() => go(2)}>
                <MonitorUp />
              </button>
              <button
                aria-label="Show source details"
                aria-expanded={popover === "source"}
                onClick={() => setPopover(popover === "source" ? null : "source")}
              >
                <Sparkles />
              </button>
              <button
                aria-label="Show demo participants"
                aria-expanded={popover === "people"}
                onClick={() => setPopover(popover === "people" ? null : "people")}
              >
                <Users />
              </button>
              <button
                aria-label="Show demo conversation"
                aria-expanded={popover === "chat"}
                onClick={() => setPopover(popover === "chat" ? null : "chat")}
              >
                <MessageSquare />
              </button>
            </div>
            <span>
              <span className="sr-led" /> Stash Live
            </span>
            {popover && (
              <div className="tour-popover" role="status">
                <strong>
                  {popover === "people"
                    ? "In this room"
                    : popover === "source"
                      ? "Connected material"
                      : "Meeting conversation"}
                </strong>
                <p>
                  {popover === "people"
                    ? "Mira Shah · Jamie Lee · Alex Rivera · You"
                    : popover === "source"
                      ? "Build brief, section 3. Open the second tour step to see the referenced passage."
                      : "Jamie · Nine days works. Let's review the fit before the next run."}
                </p>
                <button onClick={() => setPopover(null)}>Close</button>
              </div>
            )}
          </div>
          <div className="tour-story" aria-live="polite">
            <div>
              <span className="sr-label">{String(step + 1).padStart(2, "0")} / 05</span>
              <h3>{moment.title}</h3>
              <p>{moment.detail}</p>
            </div>
            <button className="sr-primary" onClick={() => go(step + 1)}>
              {moment.next}
              <ArrowRight />
            </button>
          </div>
          <div className="tour-timeline" data-playing={playing && visible}>
            <button
              aria-label={playing ? "Pause tour" : "Play tour"}
              aria-pressed={playing}
              onClick={() => setPlaying(!playing)}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <div role="group" aria-label="Tour chapters">
              {moments.map((m, i) => (
                <button
                  key={m.name}
                  aria-pressed={step === i}
                  onClick={() => {
                    setPlaying(false);
                    go(i);
                  }}
                >
                  <i />
                  <span>{m.name}</span>
                </button>
              ))}
            </div>
            <button aria-label="Previous chapter" onClick={() => go(step - 1)}>
              <ArrowLeft />
            </button>
          </div>
        </div>
      </IdeaGarden>
    </section>
  );
}
