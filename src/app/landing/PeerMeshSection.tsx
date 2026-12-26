import { CountUp } from "./MobileMotion";
import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { InkHeading } from "./InkHeading";
import { SpringRail } from "../components/SpringRail";
import { useSceneActive } from "./useSceneActive";

type FlowMode = "media" | "card" | "screen" | "signal";

const MODE_LABELS: { id: FlowMode; label: string }[] = [
  { id: "media", label: "Media" },
  { id: "card", label: "Cards" },
  { id: "screen", label: "Screen" },
  { id: "signal", label: "Relay" },
];

const PEERS = [
  { id: "mira", name: "Mira", skin: "#d7a58b", hair: "#453635", shirt: "#656b83", bg: "#e9e5f2", darkBg: "#2c2838" },
  { id: "jamie", name: "Jamie", skin: "#ba8063", hair: "#372e36", shirt: "#5f7a72", bg: "#e1ebe6", darkBg: "#22302d" },
  { id: "alex", name: "Alex", skin: "#edc0a3", hair: "#6b4836", shirt: "#6c648f", bg: "#e5e4f0", darkBg: "#292838" },
  { id: "priya", name: "Priya", skin: "#c88d6e", hair: "#2b2329", shirt: "#8d6a78", bg: "#efe5e8", darkBg: "#33262c" },
  { id: "devon", name: "Devon", skin: "#9f6b51", hair: "#242024", shirt: "#5a6f82", bg: "#e2e8ee", darkBg: "#232c36" },
  { id: "sora", name: "Sora", skin: "#e7b99e", hair: "#4c3932", shirt: "#7d725d", bg: "#eeeae2", darkBg: "#312d26" },
] as const;

const CX = 250;
const CY = 136;
const RX = 160;
const RY = 90;
const RELAY = { x: 250, y: 318 };

function nodePositions(count: number) {
  if (count === 2) {
    return [
      { x: 122, y: CY + 10 },
      { x: 378, y: CY + 10 },
    ];
  }
  if (count === 3) {
    return [
      { x: CX, y: CY - 74 },
      { x: 368, y: CY + 62 },
      { x: 132, y: CY + 62 },
    ];
  }
  if (count === 4) {
    return [
      { x: 138, y: CY - 66 },
      { x: 362, y: CY - 66 },
      { x: 362, y: CY + 66 },
      { x: 138, y: CY + 66 },
    ];
  }
  if (count === 5) {
    return Array.from({ length: 5 }, (_, i) => {
      const a = ((-90 + i * 72) * Math.PI) / 180;
      return { x: CX + Math.cos(a) * RX * 0.94, y: CY + 4 + Math.sin(a) * RY * 0.96 };
    });
  }
  const angles = [-120, -60, 0, 60, 120, 180];
  return angles.map(deg => {
    const a = (deg * Math.PI) / 180;
    return { x: CX + Math.cos(a) * RX, y: CY + Math.sin(a) * RY };
  });
}

function MiniAvatar({ person, clipId }: { person: (typeof PEERS)[number]; clipId: string }) {
  return (
    <g style={{ "--pm-av-light": person.bg, "--pm-av-dark": person.darkBg } as CSSProperties}>
      <defs>
        <clipPath id={clipId}>
          <circle cx="0" cy="0" r="19" />
        </clipPath>
      </defs>
      <circle cx="0" cy="0" r="19" className="pm-avatar-bg" />
      <g clipPath={`url(#${clipId})`}>
        <path d="M-17 22c2-10 8-13 17-13s15 3 17 13" fill={person.shirt} />
        <ellipse cx="0" cy="-2.5" rx="8" ry="9.5" fill={person.skin} />
        <path
          d="M-8.5 -3.5C-9 -13 8.5 -14 8.5 -3.5c-3.5-2.5-7-3.5-9.5-5-2 2.5-4.5 4.5-7.5 5Z"
          fill={person.hair}
        />
      </g>
    </g>
  );
}

const FLOW_CYCLE: FlowMode[] = ["media", "card", "screen", "signal"];

export default function PeerMeshSection() {
  const { ref, active } = useSceneActive<HTMLElement>();
  const uid = useId().replace(/:/g, "");
  const [count, setCount] = useState(6);
  const [mode, setMode] = useState<FlowMode>("media");
  const [selected, setSelected] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [userPicked, setUserPicked] = useState(false);

  const running = active && !paused;
  const positions = useMemo(() => nodePositions(count), [count]);
  const activePeers = PEERS.slice(0, count);
  const linkCount = (count * (count - 1)) / 2;
  const focused = selected !== null && selected < count ? selected : null;

  useEffect(() => {
    if (!running || userPicked) return;
    const timer = window.setInterval(() => {
      setMode(prev => FLOW_CYCLE[(FLOW_CYCLE.indexOf(prev) + 1) % FLOW_CYCLE.length]);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [running, userPicked]);

  useEffect(() => {
    if (selected !== null && selected >= count) setSelected(null);
  }, [count, selected]);

  const edges = useMemo(() => {
    const list: { i: number; j: number; d: string; key: string }[] = [];
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const a = positions[i];
        const b = positions[j];
        list.push({
          i,
          j,
          d: `M${a.x.toFixed(1)} ${a.y.toFixed(1)} L${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
          key: `${i}-${j}`,
        });
      }
    }
    return list;
  }, [count, positions]);

  const modeSummary =
    mode === "media"
      ? focused !== null
        ? `${activePeers[focused].name} connects directly to ${count - 1} ${count - 1 === 1 ? "peer" : "peers"}`
        : `${linkCount} direct encrypted links carry audio and video`
      : mode === "card"
        ? "Mira composites the card into her video track without renegotiation"
        : mode === "screen"
          ? `${activePeers[Math.min(1, count - 1)].name} streams screen share directly to each peer`
          : "Only setup signals and card state pass through the Orumi relay";

  const presenterIdx = Math.min(1, count - 1);

  return (
    <section
      ref={ref}
      id="peer-mesh"
      className="sky-story peer-mesh-story"
      aria-label="Peer-to-peer meeting room"
      data-active={running}
      data-mode={mode}
    >
      <div className="peer-mesh-copy">
        <InkHeading>
          Peer to peer,
          <br />
          <span className="story-accent">up to six.</span>
        </InkHeading>
        <p>
          Audio, video, shared screens, and cards travel straight between browsers over DTLS-SRTP. Up to
          six people share one direct mesh. Our server only relays setup signals and card state.
        </p>
        <Link to="/meet">
          Start a peer room <ArrowUpRight size={16} />
        </Link>
      </div>

      <div className="peer-mesh-frame">
        <div className="demo-bar peer-mesh-bar">
          <span className="pm-live">
            {count} people · <CountUp to={linkCount} running={running}/> direct {linkCount === 1 ? "link" : "links"}
          </span>
          <div className="pm-size-pick" role="group" aria-label="Participants in room">
            {[2, 3, 4, 5, 6].map(n => (
              <button
                key={n}
                type="button"
                aria-pressed={count === n}
                onClick={() => {
                  setCount(n);
                  setUserPicked(true);
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <span className="pm-enc">DTLS-SRTP</span>
        </div>

        <div className="peer-mesh-stage">
          <svg
            viewBox="0 0 500 356"
            className="peer-mesh-svg"
            role="img"
            aria-label={`Interactive peer-to-peer mesh diagram with ${count} participants and ${linkCount} direct connections`}
          >
            {/* Subtle relay lines drawn only when relevant, anchored below peer labels */}
            <g className="pm-relay-layer">
              {positions.map((pos, i) => {
                const activeRelay = mode === "signal";
                const startY = pos.y + 39;
                const d = `M${pos.x.toFixed(1)} ${startY.toFixed(1)} Q${((pos.x + RELAY.x) / 2).toFixed(1)} ${((startY + RELAY.y - 16) / 2 + 6).toFixed(1)} ${RELAY.x} ${RELAY.y - 16}`;
                return (
                  <g key={`r-${i}`} data-relay-active={activeRelay}>
                    <path d={d} className="pm-relay-line" />
                    {running && activeRelay && (
                      <circle r="2.6" className="pm-signal-dot">
                        <animateMotion
                          dur={`${2.2 + (i % 3) * 0.4}s`}
                          repeatCount="indefinite"
                          path={d}
                          keyPoints="0;1;0"
                          keyTimes="0;0.5;1"
                          calcMode="linear"
                        />
                      </circle>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Clean direct peer-to-peer edges */}
            <g className="pm-edge-layer">
              {edges.map((edge, idx) => {
                const fromMira = edge.i === 0 || edge.j === 0;
                const fromPresenter = edge.i === presenterIdx || edge.j === presenterIdx;
                const touched = focused === null || edge.i === focused || edge.j === focused;
                const isCardFlow = mode === "card" && fromMira;
                const isScreenFlow = mode === "screen" && fromPresenter;
                const emphasized =
                  mode === "signal"
                    ? false
                    : focused !== null
                      ? edge.i === focused || edge.j === focused
                      : mode === "media"
                        ? true
                        : isCardFlow || isScreenFlow;
                const packetDir =
                  mode === "card"
                    ? edge.i === 0
                      ? "0;1"
                      : "1;0"
                    : mode === "screen"
                      ? edge.i === presenterIdx
                        ? "0;1"
                        : "1;0"
                      : idx % 2 === 0
                        ? "0;1"
                        : "1;0";
                const dur = mode === "screen" ? 1.5 : mode === "card" ? 1.9 : 2.6 + (idx % 4) * 0.4;
                const begin = `-${((idx * 0.41) % 2.4).toFixed(2)}s`;

                return (
                  <g
                    key={edge.key}
                    className="pm-edge"
                    data-emphasized={emphasized}
                    data-dim={!touched || (mode !== "media" && !emphasized)}
                    data-flow={isCardFlow ? "card" : isScreenFlow ? "screen" : "media"}
                  >
                    <path d={edge.d} className="pm-edge-base" />
                    {running && emphasized && (
                      isCardFlow ? (
                        <rect x="-3.5" y="-2.5" width="7" height="5" rx="1.5" className="pm-packet-card">
                          <animateMotion dur={`${dur}s`} begin={begin} repeatCount="indefinite" path={edge.d} keyPoints={packetDir} keyTimes="0;1" calcMode="linear" />
                        </rect>
                      ) : (
                        <circle
                          r={isScreenFlow ? 3 : 2.5}
                          className={isScreenFlow ? "pm-packet-screen" : "pm-packet-media"}
                        >
                          <animateMotion dur={`${dur}s`} begin={begin} repeatCount="indefinite" path={edge.d} keyPoints={packetDir} keyTimes="0;1" calcMode="linear" />
                        </circle>
                      )
                    )}
                  </g>
                );
              })}
            </g>

            {/* Clean flat Orumi relay pill with generous spacing */}
            <g className="pm-relay-node" transform={`translate(${RELAY.x}, ${RELAY.y})`} data-lit={mode === "signal"}>
              <rect x="-92" y="-16" width="184" height="32" rx="16" className="pm-relay-rect" />
              <text x="0" y="4" textAnchor="middle" className="pm-relay-label">
                Orumi relay · signaling only
              </text>
            </g>

            {/* Clean participant avatars */}
            {positions.map((pos, i) => {
              const person = activePeers[i];
              const isFocused = focused === i;
              const isCardSource = mode === "card" && i === 0;
              const isScreenSource = mode === "screen" && i === presenterIdx;
              const isMutedDim = focused !== null && focused !== i;
              return (
                <g
                  key={person.id}
                  transform={`translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`}
                  className="pm-node"
                  data-focused={isFocused}
                  data-source={isCardSource || isScreenSource}
                  data-dim={isMutedDim}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${person.name}'s peer connections`}
                  aria-pressed={isFocused}
                  onClick={() => {
                    setSelected(prev => (prev === i ? null : i));
                    setUserPicked(true);
                  }}
                  onKeyDown={e => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected(prev => (prev === i ? null : i));
                      setUserPicked(true);
                    }
                  }}
                >
                  <circle r="21.5" className="pm-node-ring" />
                  <MiniAvatar person={person} clipId={`${uid}-clip-${person.id}`} />
                  <text textAnchor="middle" y="34" className="pm-name-text">
                    {person.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <p className="sr-only" aria-live="polite">{modeSummary}</p>

        <div className="demo-bottom pm-controls">
          <div role="group" aria-label="Network traffic layer">
            <SpringRail />
            {MODE_LABELS.map(item => (
              <button
                key={item.id}
                type="button"
                aria-pressed={mode === item.id}
                onClick={() => {
                  setMode(item.id);
                  setUserPicked(true);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setPaused(p => !p);
              setUserPicked(false);
            }}
            aria-label={paused ? "Resume animation" : "Pause animation"}
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
            {paused ? "Play" : "Pause"}
          </button>
        </div>
      </div>
    </section>
  );
}
