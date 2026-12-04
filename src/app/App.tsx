import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  ChevronDown,
  Menu,
  Radio,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "./auth/AuthContext";
import { isDemoSession } from "@/lib/auth";
import { useMotionPrefs } from "./motion";
import MeetingExample from "./landing/MeetingExample";
import SketchBench from "./landing/SketchBench";
import CharacterInterlude from "./landing/CharacterInterlude";
import ListeningHero from "./landing/ListeningHero";
import { ThoughtTrail } from "./landing/ThoughtTrail";
import { GardenAnimal } from "./landing/GardenAnimals";
import { BrandMark, Instrument } from "./landing/SignalArt";
import "./landing/signal.css";
import "./landing/garden.css";
import "./landing/experience.css";

const navigation = [
  { label: "Meeting demo", href: "#demo" },
  { label: "How it works", href: "#features" },
  { label: "Sketchpad", href: "#sketchpad" },
];
const steps = [
  {
    kind: "capture",
    name: "Ask the question.",
    caption: "Capture",
    text: "Speak during a rehearsal or type a topic in a meeting. Start with the detail the room needs.",
  },
  {
    kind: "source",
    name: "Read the evidence.",
    caption: "Reference",
    text: "In the demo, each answer opens onto the passage behind it. Read the date, figure or wording in context.",
  },
  {
    kind: "stage",
    name: "Share the answer.",
    caption: "Presentation",
    text: "Use a card for the part everyone should see. Take it off stage when the conversation moves on.",
  },
] as const;

function Brand() {
  return (
    <span className="sr-brand">
      <BrandMark />
      Stash Live
    </span>
  );
}

function Header({ workspace }: { workspace: boolean }) {
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeOutside = (e: PointerEvent) => {
      if (e.target instanceof Node && !header.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const desktop = matchMedia("(min-width: 761px)");
    const closeOnResize = () => {
      if (desktop.matches) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", escape);
    desktop.addEventListener("change", closeOnResize);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", escape);
      desktop.removeEventListener("change", closeOnResize);
    };
  }, [open]);
  return (
    <header className="sr-header" ref={header}>
      <div className="sr-wrap sr-nav">
        <a href="#main" aria-label="Stash Live home" onClick={() => setOpen(false)}>
          <Brand />
        </a>
        <nav aria-label="Sections" className="sr-desktop-nav">
          {navigation.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="sr-nav-actions">
          <Link className="sr-account" to={workspace ? "/dashboard" : "/signup"}>
            {workspace ? "Dashboard" : "Get started"}
          </Link>
          <Link className="sr-nav-meet" to="/meet">
            <Video />
            Meeting room
          </Link>
          <button
            className="sr-menu-toggle"
            type="button"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            aria-controls="sr-mobile-nav"
            ref={trigger}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      <nav id="sr-mobile-nav" hidden={!open} aria-label="Mobile navigation" className="sr-mobile-nav">
        {navigation.map((n) => (
          <a key={n.href} href={n.href} onClick={() => setOpen(false)}>
            {n.label}
            <ArrowDown />
          </a>
        ))}
        <Link to={workspace ? "/dashboard" : "/signup"}>
          {workspace ? "Dashboard" : "Get started"}
          <ArrowRight />
        </Link>
      </nav>
    </header>
  );
}

function Footer({ workspace }: { workspace: boolean }) {
  const { reduced, toggle } = useMotionPrefs();
  return (
    <footer className="sr-footer">
      <div className="sr-wrap">
        <div className="sr-footer-cta" id="meet">
          <div>
            <p className="sr-label">
              <Radio /> Stash Live meetings
            </p>
            <h2>
              Bring it into
              <br />
              the room.
            </h2>
          </div>
          <ThoughtTrail/>
          <div className="sr-footer-start">
            <p>Open the meeting lobby to start a call or join one with a code.</p>
            <Link className="sr-primary sr-light" to="/meet">
              Open meeting room <ArrowRight />
            </Link>
          </div>
        </div>
        <div className="sr-footer-perch" aria-hidden="true">
          <GardenAnimal kind="tortoise" />
        </div>
        <div className="sr-footer-map">
          <a href="#main" aria-label="Stash Live home">
            <Brand />
          </a>
          <div>
            <h3>Explore</h3>
            {navigation.map((n) => (
              <a href={n.href} key={n.href}>
                {n.label}
              </a>
            ))}
          </div>
          <div>
            <h3>Workspace</h3>
            <Link to="/rehearse">Rehearsal</Link>
            <Link to="/dashboard/cards">Card library</Link>
            <Link to={workspace ? "/dashboard" : "/signup"}>
              {workspace ? "Dashboard" : "Create account"}
            </Link>
          </div>
          <div>
            <h3>Resources</h3>
            <Link to="/docs">Documentation</Link>
            <Link to="/help">Help centre</Link>
            <Link to="/setup/data">Connect a source</Link>
          </div>
        </div>
        <div className="sr-footer-base">
          <span>© {new Date().getFullYear()} Stash Live</span>
          <button type="button" aria-pressed={!reduced} onClick={toggle}>
            <Activity />
            {reduced ? "Motion reduced" : "Motion on"}
          </button>
          <a href="#main">
            Back to top <ArrowUp />
          </a>
        </div>
      </div>
    </footer>
  );
}

export default function App() {
  useEffect(() => {
    document.title = "Stash Live — Give the room an answer.";
  }, []);
  const { status, session } = useAuth();
  const workspace = status === "signed-in" && !isDemoSession(session);
  return (
    <div className="signal-home">
      <a className="sr-skip" href="#main">
        Skip to content
      </a>
      <Header workspace={workspace} />
      <main id="main" tabIndex={-1}>
        <ListeningHero />
        <MeetingExample />
        <section id="features" className="sr-flow">
          <div className="sr-wrap">
            <div className="sr-section-heading">
              <div>
                <p className="sr-label">
                  <Activity /> The meeting flow
                </p>
                <h2>From voice to shared fact.</h2>
              </div>
            </div>
            <div className="sr-step-grid">
              {steps.map((step) => (
                <article className={"sr-step sr-step-" + step.kind} key={step.kind}>
                  <div className="sr-step-art">
                    <Instrument kind={step.kind} />
                  </div>
                  <div className="sr-step-copy">
                    <p className="sr-label">{step.caption}</p>
                    <h3>{step.name}</h3>
                    <p>{step.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
        <SketchBench />
        <CharacterInterlude />
        <section className="sr-guide" id="integrations">
          <div className="sr-wrap sr-guide-inner">
            <div>
              <p className="sr-label">
                <BookOpen /> Field guide
              </p>
              <h2>Before the call.</h2>
            </div>
            <div className="sr-questions">
              <details>
                <summary>
                  How do I start or join a meeting?
                  <ChevronDown />
                </summary>
                <p>
                  Open the meeting lobby to create a new room or enter an invite code. You can check your
                  camera and microphone before joining. <Link to="/meet">Open the lobby ↗</Link>
                </p>
              </details>
              <details>
                <summary>
                  Can I practise with a card first?
                  <ChevronDown />
                </summary>
                <p>
                  Open rehearsal to try a topic and see the card before your call. You can also use a prepared
                  card from your library. <Link to="/rehearse">Go to rehearsal ↗</Link>
                </p>
              </details>
              <details>
                <summary>
                  Where do I connect my material?
                  <ChevronDown />
                </summary>
                <p>
                  Sign in and open data setup to choose the material you want to work with. The meeting demo
                  above uses an example brief. <Link to="/setup/data">Open data setup ↗</Link>
                </p>
              </details>
              <details>
                <summary>
                  Can others see my sketch?
                  <ChevronDown />
                </summary>
                <p>
                  This sketchpad runs in your browser. The model stays on this page. Shared 3D objects are
                  planned for the meeting room.
                </p>
              </details>
            </div>
          </div>
        </section>
      </main>
      <Footer workspace={workspace} />
    </div>
  );
}
