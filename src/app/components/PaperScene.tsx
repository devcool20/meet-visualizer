import { GardenAnimal } from "../landing/GardenAnimals";
import { useSceneActive } from "../landing/useSceneActive";
import "./paper-scene.css";

/** A small landscape printed behind the courier. The sheet is decorative. */
export function PaperScene({ home = false }: { home?: boolean }) {
  const { ref, active } = useSceneActive<HTMLDivElement>();
  return <div ref={ref} className="paper-scene" data-active={active} aria-hidden="true">
    <svg viewBox="0 0 500 212" fill="none" stroke="#675071" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="361" cy="87" r="68" fill="#f5d8a6" stroke="none"/>
      <path d="M6 159Q94 86 216 140T491 121L491 183H6Z" fill="#e2d8eb" stroke="#bda6ce"/>
      <path d="M6 178Q87 136 164 158T316 157T491 148V198H6Z" fill="#ccdbc2" stroke="#8eaa8a"/>
      <path d="M6 185Q97 154 184 178T349 175T491 173" stroke="#94a886"/>
      <g className="paper-cloud" fill="#fffaf0">
        <path d="M29 78q-2-12 16-13 12-31 34-3 22-3 24 16Z"/>
        <path d="M247 46q1-9 13-9 8-22 25-2 16 0 16 11Z"/>
      </g>
      <path pathLength="1" className="paper-route" d="M12 130C49 96 111 144 86 161S53 97 179 98 252 119 327 89" strokeDasharray=".012 .014" />
      <path d="M364 184v-76h15v76" fill="#bc906f"/>
      <path d="M330 127V85a24 24 0 0 1 24-24h52q26 1 26 27v39Z" fill="#b8a0d4"/>
      <path d="M330 127V86a24 24 0 0 1 48 0v41Z" fill="#78528b"/>
      <path d="M338 80h31v6h-31z" fill="#42344d"/>
      <path d="M330 126h48l-28 18h-53Z" fill="#e2cfea"/>
      <path d="M395 108V72h23V55h-23" fill="#ed997e" strokeWidth="3"/>
      <circle cx="395" cy="108" r="4" fill="#f7da96"/>
      <g fill="#889c77" stroke="#657857">
        <path d="M435 183q-3-34 26-48-4 28-26 48-22-6-24-27 19 5 24 27Z"/>
        <path d="M109 194q-20-12-21-29 22 5 21 29 1-27 24-33-5 24-24 33Z"/>
      </g>
      <path d="M436 183q-6-24-3-42M113 194l-2-38" stroke="#61775f"/>
      {[ [433,141],[111,156] ].map(([x,y])=><g key={x} transform={`translate(${x} ${y})`}>
        <path d="M0-5C9-16 14-2 7 0 17 7 4 14 0 6-6 16-15 6-7 0-16-8-4-14 0-5Z" fill="#e7a5a5"/>
        <circle r="3.5" fill="#ffe396"/>
      </g>)}
      <path d="M447 48l9-10m-5 21 14-3m-29-16 1-12" strokeWidth="2"/>
    </svg>
    <GardenAnimal kind={home ? "tortoise" : "bird"} />
  </div>;
}

export function FieldBook() {
  return <svg className="field-book" aria-hidden="true" viewBox="0 0 220 132" stroke="#604b70" strokeWidth="1.65" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="108" cy="114" rx="89" ry="8" fill="#583764" opacity=".09" stroke="none"/>
    <path d="M17 49q46-6 93 9 43-17 92-9l6 59q-51-7-98 10-45-16-99-10Z" fill="#a88ac8"/>
    <path d="M25 38q45-3 85 17 36-20 84-17l6 62q-53-4-90 14-42-17-92-14Z" fill="#fffaf0"/>
    <path d="M110 55v58M38 55q27 0 55 10M37 66q27 0 55 10M36 77q27 0 44 7"/>
    <path d="M62 43l-4 68 10-6 8 9 2-66" fill="#efab92"/>
    <g className="book-sprig">
      <path d="M137 91q19-23 17-64M150 69q-27-3-26-23 20 1 26 23Zm-4 9q12-22 34-18-5 19-34 18Z" fill="#abc299"/>
      <path d="M155 37q-27-4-24-22 3-6 12-3 6-14 15-3 16-7 16 10 13 11-19 18Z" fill="#f1c88c"/>
      <path d="M143 16l12 21 8-21m-8 21 14-12"/>
    </g>
  </svg>;
}
