import { SceneIllustration } from "./SceneIllustration";
import { useRef } from "react";
import { useEffect } from "react";
import { useSceneActive } from "./useSceneActive";
export function ThoughtTrail() {
  const { ref, active } = useSceneActive<HTMLDivElement>();
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (active) svg.current?.unpauseAnimations();
    else svg.current?.pauseAnimations();
  }, [active, ref]);
  return (
    <div
      ref={ref}
      data-active={active}
      className="sr-footer-thoughts studio-footer sculpted-instrument"
    >
      <svg
        ref={svg}
        className="flat-instrument"
        viewBox="0 0 420 240"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M5 168C85 168 100 58 197 69S288 186 409 96"
          stroke="#b49cc5"
          strokeWidth="1.2"
        />
        <path
          d="M8 177C92 177 105 67 197 78S290 195 413 105"
          stroke="#d9cbdf"
          strokeWidth=".8"
        />
        {[0, 1, 2].map((i) => (
          <g key={i} className={"studio-footer-card studio-footer-card-" + i}>
            <animateMotion
              path="M5 168C85 168 100 58 197 69S288 186 409 96"
              dur="16s"
              begin={-i * 5.333 + "s"}
              repeatCount="indefinite"
              rotate="auto"
            />
            <rect
              x="-42"
              y="-49"
              width="84"
              height="98"
              rx="5"
              fill={["#fffaf0", "#e9dff0", "#dce8db"][i]}
              stroke="#a98dbb"
            />
            <path d="M-31-34h25m-25 60h61m-61 7h41" stroke="#b5a1bf" />
            {i === 0 ? (
              <>
                <circle cy="-3" r="17" stroke="#9c82ae" />
                <path d="m-5-9 13 8-13 7Z" fill="#b8a0c9" stroke="none" />
              </>
            ) : i === 1 ? (
              <>
                <path
                  d="M-25 16v-25m13 25v-38M1 16v-18m13 18v-29m13 29v-20"
                  stroke="#a48bb6"
                  strokeWidth="6"
                />
                <path d="M-30 18h61" stroke="#beabcb" />
              </>
            ) : (
              <>
                <path d="m-23-1 16 16 30-37" stroke="#8aa58b" strokeWidth="3" />
                <circle r="28" stroke="#abc0a6" />
              </>
            )}
          </g>
        ))}
        <circle cx="7" cy="169" r="3" fill="#af92c5" />
        <circle cx="410" cy="99" r="3" fill="#af92c5" />
      </svg>
      <SceneIllustration subject="trail" active={active} />
    </div>
  );
}
