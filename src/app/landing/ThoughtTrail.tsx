import { useSceneActive } from "./useSceneActive";
export function ThoughtTrail() {
  const { ref, active } = useSceneActive<SVGSVGElement>();
  return (
    <svg
      ref={ref}
      data-active={active}
      className="sr-footer-thoughts"
      aria-hidden="true"
      viewBox="0 0 340 200"
    >
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path
          className="footer-thread"
          key={i}
          d={`M5 ${123 + i * 4}C80 ${20 + i * 4} 175 ${195 - i * 4} 330 ${63 + i * 4}`}
          fill="none"
          stroke="#a891bc"
          strokeWidth=".75"
        />
      ))}
      {["Question", "Source", "Shared"].map((label, i) => (
        <g className="footer-thought-card" key={label} style={{ animationDelay: -i * 3.5 + "s" }}>
          <rect
            x="-30"
            y="-23"
            width="65"
            height="48"
            rx="5"
            fill={i === 1 ? "#f1d3b0" : "#e7dcee"}
            stroke="#b39bc5"
          />
          <text x="-22" y="-8" fill="#5a416d" fontSize="7" fontFamily="Manrope, sans-serif">
            {label}
          </text>
          <path d="M-21 1h42m-42 7h29m-29 7h35" stroke="#9a83ad" strokeWidth="1" />
        </g>
      ))}
    </svg>
  );
}
