import { SceneIllustration } from "./SceneIllustration";
import { useId } from "react";
export type AnimalKind = "elephant" | "monkey" | "bird" | "tortoise";
/** Original paper-and-ink characters; joints are separate so motion follows anatomy. */
export function GardenAnimal({kind,className="",juggling=false,active=true}:{kind:AnimalKind;className?:string;juggling?:boolean;active?:boolean}){
 const id=useId().replace(/:/g,"");
 return <span className={"garden-animal sculpted-animal garden-"+kind+" "+className}>
 <svg className="studio-characters" viewBox={kind==="monkey"?"0 0 240 330":"0 0 360 260"} fill="none" stroke="#64516e" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 <defs><pattern id={id+"ink"} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(24)"><path d="M0 0v7" stroke="#715080" strokeWidth=".6" opacity=".22"/></pattern></defs>
 {kind==="elephant"&&<g>
  <g className="studio-wing-back"><path d="M166 119C126 63 159 23 178 42c10 11 3 27-1 37 24-38 51-35 48-14-1 17-28 44-42 55Z" fill="#efe5d1"/><path d="M172 111q-12-35 2-60m4 55q19-39 39-43" stroke="#ba9c90"/></g>
  <path d="M87 140q-29 1-25-27" strokeWidth="3"/>
  <g className="studio-elephant-feet"><path d="m112 173-4 27q14 11 30 2l9-27m54-1 5 25q14 9 28-2l-4-27" fill="#b8a0cc"/><path d="m116 196 1 8m8-7 1 8m87-10 2 7m8-9 2 7"/></g>
  <path d="M90 126c7-39 40-58 84-51 52 7 67 38 57 79-9 33-50 42-88 35-42-7-62-30-53-63Z" fill="#d6c3e4"/>
  <path d="M90 130c4-34 30-52 59-53-23 23-21 81 16 109-45-4-76-22-75-56Z" fill={`url(#${id}ink)`} stroke="none"/>
  <path d="M211 100c20-30 61-21 71 7 11 30-5 53 7 67 8 8 19 3 18-6 18 3 10 29-8 31-31 5-40-25-40-54l-34 5Z" fill="#d6c3e4"/>
  <path d="M225 111c-17-27-53-17-49 13 2 27 35 42 49 15 7-11 8-17 0-28Z" fill="#e9cbd0"/><path d="M217 114c-16-13-31 2-22 20" stroke="#bd99ac"/>
  <path d="M266 117q6-7 12-1" strokeWidth="2.5"/><circle cx="271" cy="130" r="5" fill="#ddaeb6" stroke="none"/>
  <path d="m271 145 7 12 6-16" fill="#fff9eb"/><path d="M286 176q10 13 17 1" />
  <g className="studio-wing-front"><path d="M156 114C101 85 96 43 117 40c15-2 23 25 29 36-3-38 22-59 35-42 13 16-7 57-25 80Z" fill="#fff7e6"/><path d="M149 105q-24-25-29-52m35 43q3-35 19-54m-38 49 14-3m10-11 12-4" stroke="#bfa993" strokeWidth="1"/></g>
  <path d="m155 148 6 32 43-5-4-31Z" fill="#eed6b0"/><path d="m165 157 25-3m-23 11 20-2" stroke="#b59574"/>
 </g>}
 {kind==="bird"&&<g>
  <g className="studio-bird-wing-back"><path d="M160 141C143 89 172 48 189 50c15 3-8 34-10 42 27-19 52-10 44 3-9 18-39 40-63 46Z" fill="#d6c5df"/></g>
  <path d="m107 155-42 6 29-24-18-12 47 8" fill="#c6b2d5"/>
  <path d="M110 139c23-30 59-37 89-14 14-22 39-24 52-8 15 21 0 47-24 48-17 26-49 30-78 19-26-10-41-26-39-45Z" fill="#f4e4c7"/>
  <path d="M121 143q14 42 63 38" stroke="#d0b897"/>
  <g className="studio-bird-wing"><path d="M159 153C123 148 91 105 103 91c13-15 34 14 43 24-6-36 14-59 27-47 13 11 3 49-14 85Z" fill="#e4d5ed"/><path d="m154 141-38-39m45 32 5-51m-25 39 12-4" stroke="#b29bc5"/></g>
  <circle cx="238" cy="127" r="3" fill="#503c5e" stroke="none"/><path d="m251 132 19 7-21 8" fill="#dfb275"/>
  <path d="m214 170-4 18m13-16-2 17" stroke="#a58b70"/><g className="studio-letter"><path d="m222 158 48 13-9 34-48-13Z" fill="#fffdf5"/><path d="m222 158 18 25 30-12m-53 18 15-12m14 5 15 22" stroke="#b7a1bd"/></g>
 </g>}
 {kind==="tortoise"&&<g>
  <ellipse cx="170" cy="221" rx="110" ry="5" fill="#7e8765" opacity=".12" stroke="none"/>
  <path d="m95 183-26 8 25 5" fill="#b5c09b"/>
  <g className="studio-leg studio-leg-back"><path d="M129 182q-17 17-11 34h23l10-28m46-4 3 29h24l-8-31" fill="#abb99a"/></g>
  <path d="M214 171q22 1 38-13 16-16 33-3c20 16 7 36-11 38-20 2-36-1-54 3Z" fill="#d4ddba"/>
  <path d="M95 187C90 128 126 96 169 98c49 2 79 42 71 90Z" fill="#ddc99d"/>
  <path d="m103 174 24-35 38-16 39 16 24 36m-101-36 14 44m24-60 1 61m38-45-17 45" stroke="#ad9476"/><path d="M108 170q57-27 115 0m-114-31q49-39 101 3" stroke="#b29a7c"/>
  <path d="M94 182q73 14 146 0v15q-76 14-146-1Z" fill="#efe0bb"/>
  <g className="studio-leg studio-leg-front"><path d="M122 195q-9 13-5 24h27l5-23m47 0 4 23h28l-12-23" fill="#c9d3b0"/><path d="m123 213 1 6m9-6 1 6m75-6 1 6m9-6 1 6"/></g>
  <circle cx="278" cy="167" r="2.4" fill="#514a4d" stroke="none"/><path d="M273 181q7 4 13-1"/>
  <path d="m149 119-7-24 32-8 7 25Z" fill="#fffaf0"/><path d="m149 97 17-4m-15 10 20-5" stroke="#b9a3b7" strokeWidth=".9"/>
 </g>}
 {kind==="monkey"&&<g>
  <path d="M190 325c-29-95 14-172-2-294" stroke="#b69f7b" strokeWidth="23"/><path d="M188 319c-18-97 14-172-2-282" stroke="#e3cda7" strokeWidth="18"/><path d="M192 96q-48-30-90-9m84 67 34-30" stroke="#b69f7b" strokeWidth="12"/>
  {juggling && <g className="monkey-juggle">
    {["#edc491","#b9c7a0","#d2b4dc"].map((color,i)=><circle key={color} className="juggle-ball" r="8" fill={color}
      style={{animationDelay:-(i*1.2)+"s"}}/>)}
  </g>}
  <g className="studio-monkey">
   <path d="M110 192c-69 22-79-39-46-43 23-3 29 22 13 26" stroke="#9b7da7" strokeWidth="12"/>
   <path d="M128 143q-36-28-21-63m40 67q36-8 41-50" stroke="#a98cb5" strokeWidth="15"/><path d="m102 82 7-10m75 26 8-7" stroke="#d5b8b5" strokeWidth="9"/>
   <path d="M120 139c-27 4-38 54-18 74 22 23 60 1 57-31-1-24-17-46-39-43Z" fill="#b79ac2"/>
   <ellipse cx="126" cy="181" rx="19" ry="27" fill="#efdbc8"/>
   <path d="m106 209-21 35m58-35 24 30" stroke="#a98cb5" strokeWidth="14"/><path d="m81 245 14 2m70-8 11-6" stroke="#d5b8b5" strokeWidth="10"/>
   <circle cx="91" cy="124" r="15" fill="#d7b8c4"/><circle cx="157" cy="124" r="15" fill="#d7b8c4"/>
   <path d="M93 115c3-36 65-37 66 2 1 33-15 45-34 44-21-1-35-18-32-46Z" fill="#b79ac2"/>
   <path d="M105 117c8-16 18-4 20-3 9-16 27-4 24 15-4 27-45 26-47 1Z" fill="#f0decb"/>
   <path d="m114 123 1 2m22-2 1 2" strokeWidth="3"/><path d="M120 140q9 6 17-1"/>
   <path d="m117 90 10 7 8-7" />
  </g>
 </g>}
 </svg>
 <SceneIllustration subject={kind} active={active}/>
 </span>;
}
