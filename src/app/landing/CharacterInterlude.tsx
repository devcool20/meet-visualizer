import { useSceneActive } from "./useSceneActive";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { GardenAnimal, type AnimalKind } from "./GardenAnimals";

const creatures: { kind: AnimalKind; name: string; title: string; text: string }[] = [
  {
    kind: "elephant",
    name: "The carrier",
    title: "An idea takes flight.",
    text: "A half-formed thought can go a long way. Draw it, turn it around and give someone else a place to start.",
  },
  {
    kind: "monkey",
    name: "The explorer",
    title: "Take the long way up.",
    text: "Follow a question a little further. Open the source and see what else is there.",
  },
  {
    kind: "bird",
    name: "The messenger",
    title: "A small detail lands.",
    text: "Sometimes a date or a single number is all the conversation needs to move forward.",
  },
  {
    kind: "tortoise",
    name: "The keeper",
    title: "Something to return to.",
    text: "Give a useful answer a place in the conversation. Keep its source close enough to open again.",
  },
];

export default function CharacterInterlude() {
  const [selected, select] = useState(0);
  const character = creatures[selected];
  const { ref, active } = useSceneActive<HTMLElement>();
  return (
    <section ref={ref} data-active={active} className="sr-creature-section sr-wrap" aria-labelledby="creature-title">
      <div className="creature-portrait" data-character={character.kind}>
        <svg key={"sky-"+character.kind} className="portrait-sky" viewBox="0 0 440 340" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <circle cx={selected % 2 ? 295 : 128} cy="109" r="45" fill="#f5c784"/>
          <g stroke="#766183" strokeWidth="1.4" fill="none" strokeLinecap="round">
            <path className="breeze" d="M34 142h66q17-1 12-12t-15 0m-46 21h85M313 96h53m-79 8h64"/>
            <path d="M0 201Q95 174 237 250T440 204V340H0Z" fill="#c5b4d5"/>
            <path d="M0 269Q94 300 265 234T440 200V340H0Z" fill="#abc5ae"/>
            <path d="M0 284Q170 241 440 286V340H0Z" fill="#eee0bf"/>
            {[0,1].map(i=><g key={i} transform={i ? "translate(440 18) scale(-1 1)" : undefined}>
              <path d="M37 320Q43 244 16 213M40 295q8-43 33-59M38 310q-6-30-33-38"/>
              <path d="M29 238Q1 220 12 193q25 12 17 45ZM53 260q-6-28 27-36-1 26-27 36Z" fill="#699782"/>
            </g>)}
          </g>
        </svg>
        <GardenAnimal kind={character.kind} key={character.kind} />
        <span className="creature-ground" />
      </div>
      <div className="creature-copy">
        <p className="sr-label">A little curiosity goes a long way</p>
        <h2 id="creature-title">{character.title}</h2>
        <p aria-live="polite">{character.text}</p>
        <div className="creature-choices" role="group" aria-label="Meet the illustrated characters">
          {creatures.map((c, i) => (
            <button
              key={c.kind}
              type="button"
              aria-pressed={i === selected}
              onClick={() => select(i)}
              aria-label={c.name + ", " + c.kind}
            >
              <GardenAnimal kind={c.kind} />
              <span>{c.name}</span>
            </button>
          ))}
        </div>
        <a href={selected === 0 ? "#sketchpad" : "#demo"} className="sr-text-link">
          {selected === 0 ? "Make a shape of your own" : "Try a meeting moment"}
          <ArrowRight />
        </a>
      </div>
    </section>
  );
}
