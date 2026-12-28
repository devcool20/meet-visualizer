import type { CSSProperties, MouseEventHandler } from "react";
import { Link } from "react-router";
import { Menu, Play } from "lucide-react";
import { Video } from "../components/InkIcons";
import { HeroFriend } from "./HeroFriend";
import { InkHeading } from "./InkHeading";
import { useSceneActive } from "./useSceneActive";

const METEORS = [
  {
    len: "320px",
    travel: "max(74vw, 64vh)",
    dur: "8.6s",
    delay: "0.4s",
    tilt: "120deg",
    blaze: true,
  },
  {
    len: "170px",
    travel: "max(50vw, 46vh)",
    dur: "10.4s",
    delay: "3.4s",
    tilt: "118deg",
  },
  {
    len: "260px",
    travel: "max(66vw, 58vh)",
    dur: "9.2s",
    delay: "5.8s",
    tilt: "122deg",
    blaze: true,
  },
  {
    len: "130px",
    travel: "max(42vw, 40vh)",
    dur: "11.8s",
    delay: "7.6s",
    tilt: "117deg",
  },
  {
    len: "150px",
    travel: "max(44vw, 40vh)",
    dur: "12.4s",
    delay: "2.1s",
    tilt: "121deg",
  },
];

function Sky() {
  const sky = useSceneActive<HTMLDivElement>();
  return (
    <div
      ref={sky.ref}
      className="sky-weather"
      data-active={sky.active ? "true" : "false"}
      aria-hidden="true"
    >
      <div className="sky-meteors">
        {METEORS.map((meteor, index) => (
          <span
            key={index}
            className="meteor"
            style={{ "--tilt": meteor.tilt } as CSSProperties}
          >
            <span
              className={
                meteor.blaze ? "meteor-body meteor-blaze" : "meteor-body"
              }
              style={
                {
                  "--len": meteor.len,
                  "--travel": meteor.travel,
                  "--dur": meteor.dur,
                  "--delay": meteor.delay,
                } as CSSProperties
              }
            />
          </span>
        ))}
      </div>
      {[0, 1, 2, 3].map((i) => (
        <svg key={i} viewBox="0 0 268 100">
          <path d="M19 92C-7 92 1 63 27 60Q26 38 57 41C66 -6 147 -11 164 39Q201 23 213 58Q253 54 263 78Q269 94 244 94Z" />
          <path
            opacity=".42"
            fill="currentColor"
            d="M3 81Q6 97 37 91L238 94Q274 94 258 70Q244 85 208 75Q195 89 156 77Q108 89 73 74Q54 88 3 81"
          />
        </svg>
      ))}
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

export function FirstView({
  onMeet,
  onDemo,
}: {
  onMeet?: MouseEventHandler<HTMLAnchorElement>;
  onDemo?: MouseEventHandler<HTMLAnchorElement>;
}) {
  return (
    <section className="sky-hero" id="about">
      <Sky />
      <HeroFriend />
      <InkHeading as="h1">Orumi</InkHeading>
      <p>
        <span>Ask out loud.</span> <span>See the answer in your call.</span>
      </p>
      <div className="sky-actions">
        <Link to="/meet" className="ink-button" onClick={onMeet}>
          <Video size={16} /> Open meeting room
        </Link>
        <a href="#demo" className="snow-button" onClick={onDemo}>
          <Play size={13} fill="currentColor" /> Try the demo
        </a>
      </div>
    </section>
  );
}

export const sections = [
  ["Demo", "demo"],
  ["Vaults", "features"],
  ["Screen Ask", "screen-ask"],
  ["Sketchpad", "sketchpad"],
  ["Peer mesh", "peer-mesh"],
];

// Native links and disclosure work even before the React event handlers load.
export function EarlyNavigation() {
  const links = sections.map(([label, id]) => (
    <a key={id} href={"#" + id}>
      {label}
    </a>
  ));
  return (
    <header className="early-nav">
      <a href="/" className="early-brand">
        Orumi
      </a>
      <nav>
        {links}
        <a href="/login">Sign in</a>
      </nav>
      <span className="early-theme-slot" aria-hidden="true" />
      <a href="/meet" className="ink-button orumi-nav-cta">
        <Video size={15} /> Open meeting room
      </a>
      <details>
        <summary aria-label="Menu">
          <Menu size={20} />
        </summary>
        <nav>
          {links}
          <a href="/login">Sign in</a>
        </nav>
      </details>
    </header>
  );
}
