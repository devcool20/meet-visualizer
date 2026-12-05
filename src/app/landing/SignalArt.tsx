import { SceneIllustration } from "./SceneIllustration";
import { useId } from "react";
import { useSceneActive } from "./useSceneActive";

export function BrandMark() {
  return (
    <svg
      width="33"
      height="31"
      viewBox="0 0 34 32"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    >
      <path d="m3 19 15-8 13 5-15 8z" />
      <path d="m3 23 13 5 15-8M3 27l13 5 15-8" transform="translate(0 -2)" />
      <path d="m3 13 15-8 13 5-15 8z" />
    </svg>
  );
}

const wavePath = Array.from({ length: 220 }, (_, i) => {
  const envelope = 0.13 + 0.83 * Math.abs(Math.sin(i * 0.071) * Math.cos(i * 0.037));
  const h = 1.1 + envelope * (4 + 12 * Math.abs(Math.sin(i * 1.37)));
  return "M" + i * 4 + " " + (18 - h).toFixed(1) + "v" + (h * 2).toFixed(1);
}).join("");
export function Waveform() {
  return (
    <svg className="sr-wave" viewBox="0 0 880 36" preserveAspectRatio="none" aria-hidden="true">
      <path d={wavePath} stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function Instrument({ kind }: { kind: "capture" | "source" | "stage" }) {
  const id = useId();
  const {ref,active}=useSceneActive<HTMLDivElement>();
  return (
    <div ref={ref} data-active={active} className="sr-instrument sculpted-instrument">
    <svg className="flat-instrument"
      viewBox="0 0 300 150"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    >
      <defs>
        <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M-1 1l3-3m-2 7 6-6m-2 7 3-3" strokeWidth=".55" />
        </pattern>
      </defs>
      {kind === "capture" && (
        <g className="sr-diaphragm">
          <path d="m78 115 77-35 68 24-76 35z" fill="#d8cdec" />
          <path d="m78 115 69 24v5l-69-24zm69 24 76-35v5l-76 35z" fill={"url(#" + id + ")"} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <g key={i} transform={"translate(" + (97 + i * 16) + " " + (77 - i * 4) + ") rotate(-19)"}>
              <ellipse rx={17 + i * 1.6} ry={31 + i * 2.6} fill={i === 5 ? "#b9a1db" : "#daceeb"} />
              <ellipse rx={13 + i * 1.6} ry={27 + i * 2.6} />
              <ellipse rx={9 + i * 1.6} ry={21 + i * 2.6} />
              {i === 5 && <ellipse rx="8" ry="13" fill="#f8bb85" />}
            </g>
          ))}
        </g>
      )}
      {kind === "source" && (
        <g className="sr-pages">
          {[3, 2, 1, 0].map((i) => (
            <g key={i} transform={"translate(0 " + i * 7 + ")"}>
              <path d="m74 73 73-43 79 32-74 44z" fill={i === 0 ? "#ffddbb" : "#edb991"} />
              <path d="m74 73 78 33v4L74 77zm78 33 74-44v4l-74 44z" fill={"url(#" + id + ")"} />
            </g>
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={"M" + (114 + i * 6) + " " + (69 + i * 2.5) + "l46-27"} strokeWidth="1.1" />
          ))}
        </g>
      )}
      {kind === "stage" && (
        <g className="sr-projector">
          <path d="m84 108 80-37 56 21-82 40z" fill="#b4d6c4" />
          <path d="m84 108 54 24v7l-54-23zm54 24 82-40v7l-82 40z" fill={"url(#" + id + ")"} />
          <path d="M126 100V39l70-18v66z" fill="#d9eadb" />
          <path d="m126 39-6-3 69-18 7 3m-76 15v60l6 4" fill="#a7c4b1" />
          <path d="m133 48 55-14v40l-55 13z" fill="#bad3be" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <path
              key={i}
              d={"M" + (141 + i * 5) + " " + (73 - i * 1.2) + "v-" + (8 + 10 * Math.abs(Math.sin(i * 1.35)))}
            />
          ))}
        </g>
      )}
    </svg>
    <SceneIllustration subject={kind} active={active}/>
    </div>
  );
}
