/**
 * Hand-crafted botanical wildflowers & grass tufts placed organically along
 * the Meadow hills ridge, replacing flat Unicode glyphs with cohesive SVG art.
 */

type FlowerKind = "daisy" | "lavender" | "bud" | "tuft";

interface Blossom {
  x: number; // % left
  y: number; // % bottom
  scale: number;
  kind: FlowerKind;
  tilt: number;
  delay: number;
}

const BLOSSOMS: Blossom[] = [
  { x: 4, y: 12, scale: 1.0, kind: "daisy", tilt: -6, delay: 0.2 },
  { x: 7.5, y: 8, scale: 0.85, kind: "tuft", tilt: 0, delay: 0.9 },
  { x: 11, y: 16, scale: 0.92, kind: "lavender", tilt: 5, delay: 1.4 },
  { x: 16, y: 7, scale: 0.95, kind: "bud", tilt: -4, delay: 0.5 },
  { x: 21, y: 13, scale: 1.08, kind: "daisy", tilt: 3, delay: 2.1 },
  { x: 25.5, y: 6, scale: 0.9, kind: "tuft", tilt: 0, delay: 1.7 },
  { x: 30, y: 15, scale: 0.88, kind: "lavender", tilt: -7, delay: 0.8 },
  { x: 35, y: 9, scale: 0.95, kind: "bud", tilt: 6, delay: 2.5 },
  { x: 41, y: 12, scale: 0.85, kind: "tuft", tilt: 0, delay: 0.3 },
  { x: 46, y: 18, scale: 1.02, kind: "daisy", tilt: -4, delay: 1.9 },
  { x: 54, y: 16, scale: 0.92, kind: "lavender", tilt: 4, delay: 1.1 },
  { x: 59, y: 8, scale: 0.9, kind: "tuft", tilt: 0, delay: 2.3 },
  { x: 64, y: 14, scale: 1.05, kind: "daisy", tilt: 5, delay: 0.6 },
  { x: 69, y: 7, scale: 0.94, kind: "bud", tilt: -5, delay: 1.5 },
  { x: 74, y: 15, scale: 0.92, kind: "lavender", tilt: 3, delay: 2.8 },
  { x: 79, y: 9, scale: 0.96, kind: "daisy", tilt: -3, delay: 0.4 },
  { x: 84, y: 6, scale: 0.88, kind: "tuft", tilt: 0, delay: 1.2 },
  { x: 88, y: 14, scale: 0.98, kind: "bud", tilt: 4, delay: 2.0 },
  { x: 93, y: 10, scale: 1.04, kind: "daisy", tilt: -6, delay: 0.9 },
  { x: 96.5, y: 15, scale: 0.86, kind: "lavender", tilt: 5, delay: 1.8 },
];

function Daisy() {
  return (
    <svg viewBox="0 0 36 48" aria-hidden="true">
      <path d="M18 46Q17 31 18 18" className="mf-stem" />
      <path d="M18 35Q11 33 9 27Q15 27 18 33Z" className="mf-leaf" />
      <path d="M18 32Q25 30 27 24Q21 24 18 30Z" className="mf-leaf" />
      <g transform="translate(18 15)" className="mf-head">
        <ellipse cx="0" cy="-7" rx="3.4" ry="6.2" className="mf-petal-cream" />
        <ellipse cx="0" cy="7" rx="3.4" ry="6.2" className="mf-petal-cream" />
        <ellipse cx="-7" cy="0" rx="6.2" ry="3.4" className="mf-petal-cream" />
        <ellipse cx="7" cy="0" rx="6.2" ry="3.4" className="mf-petal-cream" />
        <ellipse cx="-5" cy="-5" rx="3.1" ry="5.6" transform="rotate(-45 -5 -5)" className="mf-petal-cream" />
        <ellipse cx="5" cy="-5" rx="3.1" ry="5.6" transform="rotate(45 5 -5)" className="mf-petal-cream" />
        <ellipse cx="-5" cy="5" rx="3.1" ry="5.6" transform="rotate(45 -5 5)" className="mf-petal-cream" />
        <ellipse cx="5" cy="5" rx="3.1" ry="5.6" transform="rotate(-45 5 5)" className="mf-petal-cream" />
        <circle r="4.2" className="mf-core" />
      </g>
    </svg>
  );
}

function Lavender() {
  return (
    <svg viewBox="0 0 32 50" aria-hidden="true">
      <path d="M16 48Q15 30 16 10" className="mf-stem" />
      <path d="M16 38Q10 34 8 28Q13 30 16 36Z" className="mf-leaf" />
      <path d="M16 35Q22 31 24 25Q19 27 16 33Z" className="mf-leaf" />
      <g className="mf-head">
        <ellipse cx="16" cy="10" rx="3.3" ry="4.4" className="mf-petal-violet" />
        <ellipse cx="12.6" cy="16" rx="3.2" ry="3.6" transform="rotate(-18 12.6 16)" className="mf-petal-violet" />
        <ellipse cx="19.4" cy="16" rx="3.2" ry="3.6" transform="rotate(18 19.4 16)" className="mf-petal-violet" />
        <ellipse cx="12.4" cy="22" rx="3.1" ry="3.5" transform="rotate(-16 12.4 22)" className="mf-petal-violet-soft" />
        <ellipse cx="19.6" cy="22" rx="3.1" ry="3.5" transform="rotate(16 19.6 22)" className="mf-petal-violet-soft" />
        <circle cx="16" cy="13" r="1.4" className="mf-dot" />
      </g>
    </svg>
  );
}

function WildBud() {
  return (
    <svg viewBox="0 0 32 44" aria-hidden="true">
      <path d="M16 42Q17 28 16 15" className="mf-stem" />
      <path d="M16 32Q10 29 9 23Q14 25 16 30Z" className="mf-leaf" />
      <g transform="translate(16 14)" className="mf-head">
        <path d="M-7 1C-9 -7 -2 -10 0 -3C2 -10 9 -7 7 1C6 7 -6 7 -7 1Z" className="mf-petal-blush" />
        <circle cx="0" cy="0" r="3" className="mf-core-soft" />
      </g>
    </svg>
  );
}

function GrassTuft() {
  return (
    <svg viewBox="0 0 32 28" aria-hidden="true">
      <path d="M16 26Q10 15 6 7" className="mf-blade" />
      <path d="M16 26Q15 12 16 3" className="mf-blade" />
      <path d="M16 26Q22 14 26 8" className="mf-blade" />
      <path d="M16 26Q11 19 9 14" className="mf-blade mf-blade-thin" />
      <path d="M16 26Q21 19 23 14" className="mf-blade mf-blade-thin" />
    </svg>
  );
}

export function MeadowFlowers({ active = true }: { active?: boolean }) {
  return (
    <div className="meadow-flowers" data-active={active ? "true" : "false"} aria-hidden="true">
      {BLOSSOMS.map((b, i) => (
        <span
          key={i}
          className={`mf-item mf-${b.kind}`}
          style={{
            left: `${b.x}%`,
            bottom: `${b.y}%`,
            transform: `scale(${b.scale}) rotate(${b.tilt}deg)`,
            animationDelay: `${b.delay}s`,
          }}
        >
          {b.kind === "daisy" && <Daisy />}
          {b.kind === "lavender" && <Lavender />}
          {b.kind === "bud" && <WildBud />}
          {b.kind === "tuft" && <GrassTuft />}
        </span>
      ))}
    </div>
  );
}
