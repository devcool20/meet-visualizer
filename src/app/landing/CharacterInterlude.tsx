import { useState } from "react";
import { ArrowRight } from "lucide-react";
import type { AnimalKind } from "./GardenAnimals";
import { SceneIllustration } from "./SceneIllustration";

const creatures: {
  kind: AnimalKind;
  name: string;
  title: string;
  text: string;
}[] = [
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
  return (
    <section
      className="sr-creature-section sr-wrap"
      aria-labelledby="creature-title"
    >
      <div className="creature-portrait" data-character={character.kind}>
        <div className="gallery-figure" key={character.kind}>
          <SceneIllustration subject={character.kind} />
        </div>
      </div>
      <div className="creature-copy">
        <p className="sr-label">A little curiosity goes a long way</p>
        <h2 id="creature-title">{character.title}</h2>
        <p aria-live="polite">{character.text}</p>
        <div
          className="creature-choices"
          role="group"
          aria-label="Meet the illustrated characters"
        >
          {creatures.map((c, i) => (
            <button
              key={c.kind}
              type="button"
              aria-pressed={i === selected}
              onClick={() => select(i)}
              aria-label={c.name + ", " + c.kind}
            >
              <span className="gallery-thumbnail">
                <SceneIllustration subject={c.kind} active={false} />
              </span>
              <span>{c.name}</span>
            </button>
          ))}
        </div>
        <a
          href={selected === 0 ? "#sketchpad" : "#demo"}
          className="sr-text-link"
        >
          {selected === 0 ? "Make a shape of your own" : "Try a meeting moment"}
          <ArrowRight />
        </a>
      </div>
    </section>
  );
}
