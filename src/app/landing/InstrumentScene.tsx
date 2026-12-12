import { useId, useState } from "react";
import type { CardSpec } from "@stash/card-spec";
import { SignalParticles } from "./SignalParticles";
import "./illustration-studio.css";

function ListeningHorn() {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      className="press-horn"
      viewBox="0 0 280 220"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={id + "brass"}
          x2=".32"
          y2="1"
          gradientUnits="objectBoundingBox"
        >
          <stop stopColor="#956b51" />
          <stop offset=".24" stopColor="#e6ba87" />
          <stop offset=".49" stopColor="#ffe9b9" />
          <stop offset=".72" stopColor="#d6a17c" />
          <stop offset="1" stopColor="#936050" />
        </linearGradient>
        <radialGradient
          id={id + "petal"}
          cx="191"
          cy="85"
          r="85"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(50 -7) skewX(-12) scale(.84 1.08)"
        >
          <stop stopColor="#65486b" />
          <stop offset=".28" stopColor="#87658e" />
          <stop offset=".65" stopColor="#b89bc0" />
          <stop offset=".94" stopColor="#e4cee4" />
          <stop offset="1" stopColor="#c2a7c6" />
        </radialGradient>
        <pattern
          id={id + "hatch"}
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(29)"
        >
          <path d="M0 0v4" stroke="#674966" strokeWidth=".5" />
        </pattern>
      </defs>
      <ellipse cx="139" cy="203" rx="91" ry="5" fill="#a293a5" opacity=".16" />
      <g className="press-inlets" stroke="#a283ad" strokeWidth="1.25">
        {[-1, 0, 1].map((i) => (
          <path
            key={i}
            pathLength="1"
            d={`M1 ${137 + i * 23} Q20 ${134 + i * 12} 46 144`}
          />
        ))}
      </g>
      <g stroke="#634b60" strokeWidth="1.45" strokeLinejoin="round">
        <path
          d="M87 193q4-6 13-7l21-3 2-44h10l2 44 22 3q10 2 12 7v5H87Z"
          fill={`url(#${id}brass)`}
        />
        <path d="M80 197q45-3 95 0v6H80Z" fill="#786276" />
        <path
          d="M92 192h71m-40-32 1 21m5-22 1 22"
          stroke="#a77a66"
          strokeWidth=".85"
        />
        <path
          d="M40 138c41 2 73-6 94-29 17-18 26-46 33-68l57 93c-24-4-49-3-75 3-36 9-68 17-109 13Z"
          fill={`url(#${id}brass)`}
        />
        <path
          d="M52 141c58 2 100-28 119-79m-120 84c59-2 108-28 147-39"
          stroke="#825e54"
          strokeWidth=".9"
        />
        <path
          d="M85 141c42-11 64-24 85-57m-80 61c48-8 81-29 103-42"
          stroke="#fff0c9"
          strokeWidth="1.4"
        />
        <path d="M40 136q-7 0-7 8t7 8h6q4-9-1-16Z" fill="#d5b18d" />
        <ellipse cx="38" cy="144" rx="3.2" ry="6.5" fill="#624955" />
        <path
          d="M144 116c-2-7 2-13 8-19m-2 36 9-6"
          strokeWidth="4"
          stroke="#856379"
        />
        <g transform="rotate(-24 199 81)">
          <path
            d="M198 10c11-6 21 3 26 15 13 2 20 16 19 31 10 10 10 27 4 41 5 15-2 30-14 36-4 14-17 21-30 16-12 7-25 0-31-13-13-3-20-17-17-31-10-13-8-29-2-40-4-15 4-29 16-34 5-14 17-22 29-21Z"
            fill={`url(#${id}petal)`}
          />
          <path
            d="M198 10q-20 33-7 76-27-29-22-55m22 55q-30-11-38-21m38 21q-21 7-36 19m36-19q-11 31-19 50m19-50q7 36 12 63m-12-63q26 31 42 47m-42-47q40 6 56 11m-56-11q37-14 52-30m-52 30q22-31 33-61"
            stroke="#795c7d"
            strokeWidth=".95"
          />
          <path
            d="M164 44q-10 18-5 27-8 22 0 32-3 18 16 29 7 15 25 13"
            stroke="#f3e5ef"
            opacity=".8"
            strokeWidth="1.8"
          />
          <path
            d="M197 84q28-12 40-25m-39 27q34-6 44-12m-44 15q25 6 44 9m-46-4q22 18 39 27m-43-22q12 26 24 39"
            opacity=".38"
            stroke="#856589"
            strokeWidth=".7"
          />
          <path
            d="M198 13q-17 34-5 68 20-32 29-53M156 66q9-22 18-30m31 109q14 2 22-13"
            stroke="#f4e2ef"
            strokeWidth="1.8"
          />
          <path
            d="M190 86q18 21 38 42-12 14-24 17Z"
            fill={`url(#${id}hatch)`}
            stroke="none"
            opacity=".5"
          />
          <ellipse cx="191" cy="85" rx="7" ry="12" fill="#5d425e" />
        </g>
        <circle cx="128" cy="150" r="5.5" fill="#cf9e76" />
        <circle cx="128" cy="150" r="1.7" fill="#684c60" />
      </g>
      <ellipse
        className="bell-proof-pulse"
        cx="193"
        cy="88"
        rx="11"
        ry="15"
        stroke="#af866d"
        strokeWidth="1.1"
      />
      <g className="horn-song" strokeLinecap="round" strokeLinejoin="round">
        <path d="M206 88 C229 88 237 51 264 62 S282 97 319 81" stroke="#785391" pathLength="1"/>
        <path d="M206 88 Q236 110 259 87 T319 81" stroke="#bd765b" pathLength="1"/>
        <path d="M206 88 Q239 46 268 78 T319 81" stroke="#788761" pathLength="1"/>
        <path d="M267 41q1 10 9 11-8 1-9 11-1-10-9-11 8-1 9-11Z" stroke="#795d81" fill="#f8d485"/>
      </g>
      <circle data-bell="" cx="193" cy="88" r="1" fill="transparent" />
    </svg>
  );
}

function BotanicalProof() {
  return (
    <svg
      className="botanical-proof"
      viewBox="0 0 200 128"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="133" cy="48" r="28" fill="#f1dcba" />
      <g stroke="#727865" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M60 118q25-20 47-56m-32 41q-5-11-15-20m26 8q17-8 36-4"
          strokeWidth="2"
        />
        <path
          d="M107 66C93 58 74 51 72 37q3-7 9-7 2-7 9-6 3-8 11-7 5-6 11-3l-3 24 12-24q7-3 12 3 9-2 12 5 8-1 10 7 6 4 4 10-18 8-52 27Z"
          fill="#c4cdac"
        />
        {[
          [-32, -30],
          [-27, -34],
          [-21, -40],
          [-16, -41],
          [-10, -46],
          [-4, -49],
          [17, -48],
          [23, -45],
          [31, -45],
          [34, -38],
          [43, -35],
          [47, -30],
        ].map(([x, y]) => (
          <path
            key={x}
            d={`M107 66q${x * 0.28} ${y * 0.44} ${x} ${y}`}
            stroke="#879375"
            strokeWidth=".8"
          />
        ))}
        <path
          d="M65 88Q43 89 35 72q0-5 5-5 1-8 8-6l7 8-3-11q5-5 10-1 8 0 8 8Z"
          fill="#d8c8d9"
          stroke="#927b94"
        />
        <path
          d="m65 88-24-18m24 18-8-28m8 28 1-24"
          stroke="#a18ba3"
          strokeWidth=".8"
        />
        <path d="M117 87q14-14 27-11-4 14-27 11Z" fill="#c2c7a8" />
      </g>
      <g stroke="#c3b6a8" strokeWidth=".8">
        <path d="M15 26v-8h9m152 82h9v-8M22 110h28m-28 4h13" />
      </g>
    </svg>
  );
}

function PrintedAnswer({ card }: { card: CardSpec }) {
  const image = card.blocks.find((block) => block.kind === "image");
  const [failed, setFailed] = useState("");
  const metric = card.blocks.find((block) => block.kind === "metric_row")
    ?.items[0];
  const paragraph =
    card.blocks.find((block) => block.kind === "text")?.paragraphs[0] ||
    card.subtitle ||
    card.blocks.find((block) => block.kind === "bullets")?.items[0] ||
    "";
  const sentence =
    paragraph.match(/^.*?[.!?](?:\s|$)/)?.[0].trim() || paragraph;
  const source = card.blocks
    .flatMap((block) => (block.kind === "status_list" ? block.rows : []))
    .find((row) => /^(source:|unverified)/i.test(row.text))
    ?.text.replace(/^source:\s*/i, "");
  return (
    <article className="press-answer" aria-label="Generated answer">
      <h3>{card.title}</h3>
      <div className="press-fact">
        {image && failed !== image.url && (
          <img
            src={image.url}
            alt={image.alt || ""}
            onError={() => setFailed(image.url)}
          />
        )}
        {metric ? (
          <p>
            <small>{metric.label}</small>
            <strong>{metric.value}</strong>
          </p>
        ) : (
          <p>{sentence}</p>
        )}
      </div>
      {source && <footer>{source}</footer>}
    </article>
  );
}

export function InstrumentScene({
  phase,
  card,
  active,
}: {
  phase: string;
  card: CardSpec | null;
  active: boolean;
}) {
  return (
    <div className="printing-bed" data-state={phase}>
      <div className="sound-source">
        <ListeningHorn />
        <div className="spoken-example" aria-hidden="true">
          <span className="voice-ribbon">{[5,10,16,8,13,6,3].map((h,i) => <i key={i} style={{height:h, animationDelay:i*65+"ms"}} />)}</span>
          {phase === "listening" ? "Listening…" : phase === "generating" ? "Finding an answer…" : card ? "Answer ready" : "“What’s a ginkgo?”"}
        </div>
      </div>
      <div className="receiving-sheet">
        <BotanicalProof />
        {!card && <div className="specimen-caption"><strong>Ginkgo biloba</strong><span>A tree with fan-shaped leaves</span></div>}
        {card && <PrintedAnswer key={card.id} card={card} />}
      </div>
      <SignalParticles phase={phase} active={active} />
    </div>
  );
}
