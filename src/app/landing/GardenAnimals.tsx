import { useId } from "react";

export type AnimalKind = "elephant" | "monkey" | "bird" | "tortoise";

/** Original articulated vector characters. Motion belongs to the enclosing scene. */
export function GardenAnimal({ kind, className = "" }: { kind: AnimalKind; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      className={"garden-animal garden-" + kind + " " + className}
      viewBox={kind === "monkey" ? "0 0 240 330" : "0 0 360 260"}
      aria-hidden="true"
      fill="none"
      stroke="#584366"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <pattern
          id={id + "-hatch"}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-22)"
        >
          <path d="M0 0v6" stroke="#584366" strokeOpacity=".24" strokeWidth="1" />
        </pattern>
        <linearGradient id={id + "-violet"} x2=".3" y2="1">
          <stop stopColor="#e5d7f1" />
          <stop offset="1" stopColor="#b29bcf" />
        </linearGradient>
      </defs>
      {kind === "elephant" && (
        <g className="animal-body">
          <path d="M87 147Q51 131 58 101Q59 96 65 100" strokeWidth="3" />
          <path d="M128 171q-2 27 17 28l25-3-2-13m38-11 2 24q11 11 31 0l-9-23" fill="#baa1d0" />
          <path
            d="M83 123C83 72 127 60 183 76c26 8 41 21 47 35l-8 56c-27 26-97 29-126 2z"
            fill={"url(#" + id + "-violet)"}
          />
          <path d="M91 150q20 45 91 28m-90-21q36 32 82 18" strokeOpacity=".4" />
          <path
            d="M128 81C99 61 94 24 123 17c21-5 35 15 48 39-4-38 15-51 32-41 20 13 11 41-2 66"
            fill="#fff5dc"
            className="animal-wing"
          />
          <g className="animal-wing" stroke="#997d9c" strokeWidth=".9">
            <path d="M128 78q-25-38-5-51m21 47q-23-37-12-47m20 47q-14-25-12-37m33 36q4-47 22-47m-12 51q22-35 13-44" />
            <path d="M122 64q21 1 28-13m28 4 20-10" />
          </g>
          <path
            d="M192 94C205 67 252 67 266 95c18 31 6 51 20 61 11 8 24 2 20-9-1-5-5-7-10-5 13-11 31 1 24 17-9 26-39 27-57 6-10-11-13-20-16-32l-41 2z"
            fill="#cbb5df"
          />
          <path
            d="M200 95c-32-14-52 4-46 31 4 20 29 30 46 7 7-10 11-25 0-38"
            fill="#e7c1c5"
            className="animal-ear"
          />
          <path d="M191 102c-18-8-29 4-24 20 3 10 13 14 23 4" stroke="#a67b9c" />
          <path d="M247 127q9 8 18 0l-12 19" fill="#fff7df" />
          <path d="M245 103q5-4 9 0" strokeWidth="2.7" />
          <circle cx="252" cy="113" r="5" fill="#dfa9b7" stroke="none" />
          <path d="m169 140 5 36 53-5-4-29z" fill="#edd0a3" />
          <path d="m178 148 32-3m-30 11 24-2m-21 11 15-1" stroke="#987958" strokeWidth="1" />
          <path d="m170 139 6-12 45-1 3 16" strokeWidth="1.2" />
          <path d="M98 130q6-26 26-32m-27 39q9-28 30-34" strokeOpacity=".3" />
          <path d="M90 125c0-22 10-34 27-39l-8 31-12 26z" fill={"url(#" + id + "-hatch)"} stroke="none" />
          <g className="animal-spark" stroke="#a08aaf">
            <path d="M39 65h12m-6-6v12M301 69h9m-4-4v9M61 206h8m-4-4v8" />
          </g>
        </g>
      )}
      {kind === "monkey" && (
        <>
          <path
            d="M172 330c-15-68-10-111-3-155s-6-95 3-145l19 1c-2 63 21 98 7 154-14 58 5 98 16 145"
            fill="#d8c1a1"
          />
          <path d="M183 325q-21-97 0-156t-1-131m10 252q-12-50 2-92m-23-93 10-42" stroke="#a99172" />
          <g className="tree-canopy" fill="#ccd7b3" stroke="#6a775e">
            <path d="M180 59C112 68 81 17 106 7c30-12 45 28 74 52z" />
            <path d="M179 55C154 0 203-20 216 3c15 27-25 39-37 52z" />
            <path d="M182 62c27-56 77-45 64-15-11 26-37 9-64 15z" />
            <path d="M167 103C112 106 86 66 106 55c27-13 39 24 61 48z" />
            <path d="M194 129c26-51 65-37 51-13-9 16-32 3-51 13z" />
          </g>
          <g stroke="#7e896c" strokeWidth=".8">
            <path d="m112 17 61 40m5-12 29-39m-8 48 36-13m-76 58-46-35" />
          </g>
          <g className="animal-climber">
            <path
              d="M111 224c-54 13-75-15-55-35 12-12 29-4 24 8-3 6-10 5-12 1"
              stroke="#7a5779"
              strokeWidth="11"
            />
            <path d="M116 194q20-27 51-17m-55 50q34 18 52-7" stroke="#917291" strokeWidth="15" />
            <path d="M157 178q18-12 21 0m-20 43q10 9 16-6" stroke="#c7a3ae" strokeWidth="8" />
            <ellipse cx="108" cy="212" rx="29" ry="36" transform="rotate(-17 108 212)" fill="#a88ba7" />
            <ellipse cx="106" cy="215" rx="17" ry="23" fill="#ead1c3" />
            <path
              className="monkey-leg monkey-leg-a"
              d="M87 222q-27 11-17 34l15 3"
              stroke="#967593"
              strokeWidth="13"
            />
            <path
              className="monkey-leg monkey-leg-b"
              d="M119 246q10 18-3 28l-12-1"
              stroke="#967593"
              strokeWidth="13"
            />
            <circle cx="78" cy="180" r="13" fill="#bc9bac" />
            <circle cx="126" cy="176" r="13" fill="#bc9bac" />
            <path d="M80 175c-6-37 52-38 48 0 8 24-12 36-26 33-20-1-29-18-22-33" fill="#987897" />
            <path
              d="M87 176c-3-16 13-18 17-9 8-14 23-7 20 9 8 13-1 24-17 24-19 0-28-10-20-24"
              fill="#f0d6bd"
            />
            <circle cx="96" cy="178" r="1.6" fill="#584366" />
            <circle cx="115" cy="177" r="1.6" fill="#584366" />
            <path d="M103 183h4m-12 5q9 9 19-1" />
          </g>
        </>
      )}
      {kind === "bird" && (
        <g className="animal-body">
          <path d="m143 143-60 35 15-30-28-1 60-23" fill="#b7c6bb" />
          <path d="M126 122c7-30 41-49 66-29 10 8 13 15 16 25l40 14-40 6c-30 39-62 36-82-16" fill="#eac5a4" />
          <path
            d="M137 125c-25-50-17-84-1-73 13 9 15 35 20 45-5-40 13-57 22-39 9 18-4 40-11 51"
            className="animal-wing"
            fill="#c5d6c5"
          />
          <path d="M137 68q-4 23 13 47m20-43-13 43" className="animal-wing" stroke="#819686" />
          <circle cx="191" cy="113" r="2.7" fill="#584366" />
          <path d="m209 119 39 13-36 4" fill="#a48b77" />
          <path d="m167 156-4 19m13-20-2 18m-17 3h12m-1-2h12" />
          <path d="m229 136 6 33 30-8-9-31z" fill="#fff8e8" />
          <path d="m235 143 19-5m-17 11 14-4" strokeWidth=".9" />
        </g>
      )}
      {kind === "tortoise" && (
        <g className="animal-body">
          <path d="m92 190-18 15 28-4" fill="#b7c8a5" />
          <path className="turtle-foot turtle-foot-a" d="m134 199-7 16 22-2 6-14" fill="#b7c8a5" />
          <path className="turtle-foot turtle-foot-b" d="m217 198 5 14 19-3-9-14" fill="#b7c8a5" />
          <path d="M96 192c0-82 120-88 143-21 9-18 41-19 45-1 6 22-23 33-45 24z" fill="#c6d5ae" />
          <path d="M96 192c-2-75 114-87 141-7z" fill="#e3cc9f" />
          <path
            d="m113 158 32-15 27 12 7 28-29 7-29-10zm32-15 8-24m19 36 24-16 17 19-7 23m-27 2 27-2m-85-1-17 4"
            stroke="#99806a"
          />
          <path d="M102 181q46-20 129-6m-121 0q8-34 35-43" stroke="#aa9470" strokeWidth=".8" />
          <path d="M96 192q68-21 141-7v8q-72-8-141 7z" fill="#b7a27f" />
          <circle cx="271" cy="174" r="2.2" fill="#584366" />
          <path d="m276 185 7-3" />
          <path d="m151 132 4-18 38-3 6 16" fill="#faf4e3" />
          <path d="m159 119 26-3m-24 8 19-2" strokeWidth=".9" />
        </g>
      )}
    </svg>
  );
}
