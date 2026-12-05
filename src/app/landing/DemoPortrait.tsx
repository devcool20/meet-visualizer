import { SceneIllustration } from "./SceneIllustration";
import { useId } from "react";
export function DemoPortrait({ person = 0 }: { person?: number }) {
  const id = useId();
  const hair = ["#453635", "#372e36", "#7f5741"][person % 3];
  const skin = ["#d7a58b", "#ba8063", "#edc0a3"][person % 3];
  return (
    <div
      className="demo-portrait sculpted-portrait"
      role="img"
      aria-label={
        [
          "Illustration of Mira, the presenter",
          "Illustration of Jamie",
          "Illustration of Alex",
        ][person % 3]
      }
    >
      <svg
        className="portrait-backdrop"
        viewBox="0 0 500 360"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={id} x2="1" y2="1">
            <stop stopColor={["#e7d9cd", "#d3e0d8", "#dbd5e8"][person % 3]} />
            <stop offset="1" stopColor="#c5c2ba" />
          </linearGradient>
        </defs>
        <rect width="500" height="360" fill={"url(#" + id + ")"} />
        <path
          d="M0 280V72h115v208m-35-208v208M0 144h115M405 40v240h95"
          fill="none"
          stroke="#fff8e8"
          strokeWidth="8"
          opacity=".6"
        />
        <path
          d="M420 280q-10-85 17-109m-18 77q-47-25-29-54 28 8 29 54m6-28q39-26 47-5-8 20-47 27"
          fill="#899e88"
          opacity=".7"
        />
        <g className="portrait-flat-person">
          <path
            d="M133 360c9-80 53-108 115-108 70 0 113 34 124 108"
            fill={person === 1 ? "#687c75" : "#656b83"}
          />
          <path d="m221 242-7 43q28 28 59-1l-10-43" fill={skin} />
          <path
            d="M167 143C162 52 316 44 323 153l-10 109-28-11-100 10z"
            fill={hair}
          />
          <ellipse cx="242" cy="164" rx="66" ry="91" fill={skin} />
          <path
            d="M171 152c-4-64 20-92 72-92 52 0 83 38 77 91-37-10-66-42-71-59-16 37-44 52-78 60"
            fill={hair}
          />
          <path
            d="m203 156 19-2m42 0 19 2"
            fill="none"
            stroke="#624333"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <g className="portrait-eyes">
            <ellipse cx="214" cy="168" rx="3" ry="4" fill="#382d2c" />
            <ellipse cx="273" cy="168" rx="3" ry="4" fill="#382d2c" />
          </g>
          <path
            d="m241 171-4 25 11 2"
            fill="none"
            stroke="#a56f59"
            strokeWidth="2"
          />
          <path
            className="portrait-mouth"
            d="M222 215q21 16 42-1-17 27-42 1"
            fill="#a46862"
            stroke="#98645c"
          />
          <path
            d="M203 283l39 35 38-35m-38 35v42"
            fill="none"
            stroke="#8990a1"
            strokeWidth="2"
          />
          <path d="M172 344q33-35 52-14l35 30h-91" fill={skin} />
        </g>
      </svg>
      <SceneIllustration
        subject={
          person % 3 === 0 ? "mira" : person % 3 === 1 ? "jamie" : "alex"
        }
        active={person === 0}
      />
    </div>
  );
}
