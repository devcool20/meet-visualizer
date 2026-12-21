import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { ArrowUpRight, LockKeyhole, Pause, Play, Radio } from "lucide-react";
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
  { id: "mira", name: "Mira", role: "Host", skin: "#d7a58b", hair: "#453635", shirt: "#656b83", bg: "#e9dff4", darkBg: "#302744" },
  { id: "jamie", name: "Jamie", role: "Presenter", skin: "#ba8063", hair: "#372e36", shirt: "#5f7a72", bg: "#dceae4", darkBg: "#213634" },
  { id: "alex", name: "Alex", role: "Product", skin: "#edc0a3", hair: "#6b4836", shirt: "#6c648f", bg: "#e3e1f2", darkBg: "#2b2842" },
  { id: "priya", name: "Priya", role: "Finance", skin: "#c88d6e", hair: "#2b2329", shirt: "#8d6a78", bg: "#f0e1e6", darkBg: "#3a2731" },
  { id: "devon", name: "Devon", role: "Ops", skin: "#9f6b51", hair: "#242024", shirt: "#5a6f82", bg: "#dce5ee", darkBg: "#22303f" },
  { id: "sora", name: "Sora", role: "Design", skin: "#e7b99e", hair: "#4c3932", shirt: "#7d725d", bg: "#ede6da", darkBg: "#362f26" },
] as const;

const CX = 250;
const CY = 158;
const RX = 166;
const RY = 114;
const RELAY = { x: 250, y: 344 };

function nodePositions(count: number) {
  if (count === 2) {
    return [
      { x: 118, y: CY },
      { x: 382, y: CY },
    ];
  }
  if (count === 3) {
    return [
      { x: CX, y: CY - 96 },
      { x: 378, y: CY + 76 },
      { x: 122, y: CY + 76 },
    ];
  }
  if (count === 4) {
    return [
      { x: 132, y: CY - 84 },
      { x: 368, y: CY - 84 },
      { x: 368, y: CY + 84 },
      { x: 132, y: CY + 84 },
    ];
  }
  if (count === 5) {
    return Array.from({ length: 5 }, (_, i) => {
      const a = ((-90 + i * 72) * Math.PI) / 180;
      return { x: CX + Math.cos(a) * RX * 0.96, y: CY + 6 + Math.sin(a) * RY * 0.96 };
    });
  }
  // Flat-top hexagon: top pair, side pair, bottom pair — leaves wide open center + clear lane to relay.
  const angles = [-120, -60, 0, 60, 120, 180];
  return angles.map(deg => {
    const a = (deg * Math.PI) / 180;
    return { x: CX + Math.cos(a) * RX, y: CY + Math.sin(a) * (RY * 1.06) };
  });
}

function MiniAvatar({ person, clipId }: { person: (typeof PEERS)[number]; clipId: string }) {
  return (
    <g style={{ "--pm-av-light": person.bg, "--pm-av-dark": person.darkBg } as CSSProperties}>
      <defs>
        <clipPath id={clipId}>
          <circle cx="0" cy="0" r="21" />
        </clipPath>
      </defs>
      <circle cx="0" cy="0" r="21" className="pm-avatar-bg" />
      <g clipPath={`url(#${clipId})`}>
        <path d="M-19 25c2-11 9-15 19-15s17 4 19 15" fill={person.shirt} />
        <ellipse cx="0" cy="-3" rx="9" ry="11" fill={person.skin} />
        <path
          d="M-9.5 -4C-10 -15 9.5 -16 9.5 -4c-4-3-8-4-11-6-2 3-5 5-8 6Z"
          fill={person.hair}
        />
        <circle cx="-3.2" cy="-2" r="1.15" fill="#2d2424" />
        <circle cx="3.2" cy="-2" r="1.15" fill="#2d2424" />
        <path d="M-3 3q3 2.5 6 0" fill="none" stroke="#8f5851" strokeWidth="1.2" strokeLinecap="round" />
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
    }, 4600);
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
        ? `${activePeers[focused].name} connects straight to ${count - 1} ${count - 1 === 1 ? "peer" : "peers"} · 0 server media hops`
        : `${linkCount} encrypted peer-to-peer links carrying audio & video`
      : mode === "card"
        ? "Mira composites the card into her video track — zero renegotiation"
        : mode === "screen"
          ? `${activePeers[Math.min(1, count - 1)].name} streams screen share directly to every peer`
          : "Only tiny SDP/ICE & card state touch the Orumi relay";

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
          up to six.
        </InkHeading>
        <p>
          Audio, video, shared screens, and cards travel straight between browsers over DTLS-SRTP. Up to
          six people share one crisp mesh — our server only relays setup signals and card state.
        </p>
        <Link to="/meet">
          Start a peer room <ArrowUpRight size={16} />
        </Link>
      </div>

      <div className="peer-mesh-frame">
        <div className="demo-bar peer-mesh-bar">
          <span className="pm-live">
            <b aria-hidden="true" />
            Full mesh · {count} people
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
          <span className="pm-enc">
            <LockKeyhole size={12} aria-hidden="true" />
            DTLS-SRTP
          </span>
        </div>

        <div className="peer-mesh-stage">
          <svg
            viewBox="0 0 500 388"
            className="peer-mesh-svg"
            role="img"
            aria-label={`Interactive peer-to-peer mesh diagram with ${count} participants and ${linkCount} direct connections`}
          >
            <defs>
              <radialGradient id={`${uid}-halo`} cx="50%" cy="42%" r="46%">
                <stop offset="0%" className="pm-halo-core" />
                <stop offset="100%" className="pm-halo-edge" />
              </radialGradient>
              <filter id={`${uid}-glow`} x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="2.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <rect width="500" height="388" fill={`url(#${uid}-halo)`} />

            {/* Subtle concentric orbit guides */}
            <ellipse cx={CX} cy={CY} rx={RX + 14} ry={RY + 22} className="pm-ring pm-ring-outer" />
            <ellipse cx={CX} cy={CY} rx={RX * 0.56} ry={RY * 0.56} className="pm-ring pm-ring-inner" />

            {/* Lightweight dashed relay paths (signaling & card state ONLY) */}
            <g className="pm-relay-layer">
              {positions.map((pos, i) => {
                const activeRelay = mode === "signal" || (focused === i && mode !== "media");
                const d = `M${pos.x.toFixed(1)} ${(pos.y + 22).toFixed(1)} Q${((pos.x + RELAY.x) / 2).toFixed(1)} ${((pos.y + RELAY.y) / 2 + 12).toFixed(1)} ${RELAY.x} ${RELAY.y - 16}`;
                return (
                  <g key={`r-${i}`} data-relay-active={activeRelay}>
                    <path d={d} className="pm-relay-line" />
                    {running && (mode === "signal" || activeRelay) && (
                      <circle r="3" className="pm-signal-dot">
                        <animateMotion dur={`${2.1 + (i % 3) * 0.45}s`} repeatCount="indefinite" path={d} keyPoints="0;1;0" keyTimes="0;0.5;1" calcMode="linear" />
                      </circle>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Direct P2P encrypted media edges */}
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
                const dur = mode === "screen" ? 1.35 : mode === "card" ? 1.8 : 2.3 + (idx % 4) * 0.35;
                const begin = `-${((idx * 0.37) % 2.4).toFixed(2)}s`;

                return (
                  <g
                    key={edge.key}
                    className="pm-edge"
                    data-emphasized={emphasized}
                    data-dim={!touched || (mode !== "media" && !emphasized)}
                    data-flow={isCardFlow ? "card" : isScreenFlow ? "screen" : "media"}
                  >
                    <path d={edge.d} className="pm-edge-base" />
                    {emphasized && <path d={edge.d} className="pm-edge-glow" />}
                    {running && emphasized && (
                      isCardFlow ? (
                        <rect
                          x="-4.5"
                          y="-3.5"
                          width="9"
                          height="7"
                          rx="2"
                          className="pm-packet-card"
                          filter={`url(#${uid}-glow)`}
                        >
                          <animateMotion dur={`${dur}s`} begin={begin} repeatCount="indefinite" path={edge.d} keyPoints={packetDir} keyTimes="0;1" calcMode="linear" />
                        </rect>
                      ) : (
                        <circle
                          r={isScreenFlow ? 4 : 3.2}
                          className={isScreenFlow ? "pm-packet-screen" : "pm-packet-media"}
                          filter={`url(#${uid}-glow)`}
                        >
                          <animateMotion dur={`${dur}s`} begin={begin} repeatCount="indefinite" path={edge.d} keyPoints={packetDir} keyTimes="0;1" calcMode="linear" />
                        </circle>
                      )
                    )}
                    {running && mode === "media" && focused !== null && (edge.i === focused || edge.j === focused) && (
                      <circle r="2.5" className="pm-packet-media pm-packet-return">
                        <animateMotion
                          dur={`${dur + 0.3}s`}
                          begin={`-${((idx * 0.5) % 1.9).toFixed(2)}s`}
                          repeatCount="indefinite"
                          path={edge.d}
                          keyPoints={edge.i === focused ? "1;0" : "0;1"}
                          keyTimes="0;1"
                          calcMode="linear"
                        />
                      </circle>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Center mesh telemetry badge */}
            <g className="pm-center-badge" transform={`translate(${CX}, ${CY})`}>
              <rect x="-56" y="-17" width="112" height="34" rx="17" className="pm-badge-rect" />
              <text textAnchor="middle" y="-2" className="pm-badge-top">
                {mode === "signal" ? "0 video bytes" : `${linkCount} direct`}
              </text>
              <text textAnchor="middle" y="10" className="pm-badge-sub">
                {mode === "signal" ? "on server" : mode === "card" ? "replaceTrack" : mode === "screen" ? "full-res share" : "P2P links"}
              </text>
            </g>

            {/* Orumi relay hub at bottom */}
            <g className="pm-relay-node" transform={`translate(${RELAY.x}, ${RELAY.y})`} data-lit={mode === "signal"}>
              <rect x="-106" y="-17" width="212" height="34" rx="17" className="pm-relay-rect" />
              <circle cx="-86" cy="0" r="4" className="pm-relay-dot" />
              <text x="6" y="4" textAnchor="middle" className="pm-relay-label">
                Orumi relay · signaling &amp; cards only
              </text>
            </g>

            {/* Participant nodes */}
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
                  {(isFocused || isCardSource || isScreenSource) && (
                    <circle r="29" className="pm-node-pulse" />
                  )}
                  <circle r="24" className="pm-node-ring" />
                  <MiniAvatar person={person} clipId={`${uid}-clip-${person.id}`} />

                  {/* Tiny live badge on card / screen source */}
                  {isCardSource && (
                    <g transform="translate(17, -18)" className="pm-mini-chip">
                      <rect x="-11" y="-8" width="22" height="16" rx="4" />
                      <path d="M-7 2h4v3h-4zM-1 -2h4v7h-4zM5 -4h3v9H5z" />
                    </g>
                  )}
                  {isScreenSource && (
                    <g transform="translate(17, -18)" className="pm-mini-chip pm-mini-chip-screen">
                      <rect x="-11" y="-8" width="22" height="16" rx="4" />
                      <rect x="-7" y="-4" width="14" height="8" rx="1.5" fill="none" strokeWidth="1.4" />
                    </g>
                  )}

                  {/* Name pill */}
                  <g transform="translate(0, 31)">
                    <rect x="-27" y="-8" width="54" height="16" rx="8" className="pm-name-pill" />
                    <text textAnchor="middle" y="3.5" className="pm-name-text">
                      {person.name}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="pm-legend" aria-live="polite">
          <span>
            <i className="pm-key-direct" aria-hidden="true" /> Direct media (P2P)
          </span>
          <span>
            <i className="pm-key-relay" aria-hidden="true" /> Signaling &amp; cards
          </span>
          <p>{modeSummary}</p>
        </div>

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
                {item.id === "signal" && <Radio size={13} aria-hidden="true" />}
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
