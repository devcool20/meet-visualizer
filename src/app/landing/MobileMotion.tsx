// Mobile adaptations of React Bits BlurText and CountUp (David Haz).
// See react-bits-license.txt. Use the landing page's existing visibility signals.
import {
  Children,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { animate } from "motion/react";
import { useReducedMotion } from "../motion";

const query = "(max-width: 650px)";
function subscribe(update: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
function isPhone() {
  return window.matchMedia(query).matches;
}
function usePhoneMotion() {
  const phone = useSyncExternalStore(subscribe, isPhone, () => false);
  const reduced = useReducedMotion();
  return phone && !reduced;
}

// Preserve explicit line breaks, selectable text and the original heading metrics.
export function BlurText({ children }: { children: ReactNode }) {
  if (!usePhoneMotion()) return <>{children}</>;
  let index = 0;
  return (
    <>
      {Children.map(children, (child) =>
        typeof child === "string"
          ? child.split(/(\s+)/).map((part, i) =>
              !part.trim() ? (
                part
              ) : (
                <span
                  key={i}
                  className="phone-word"
                  style={{ animationDelay: index++ * 32 + "ms" }}
                >
                  {part}
                </span>
              ),
            )
          : child,
      )}
    </>
  );
}

export function CountUp({ to, running }: { to: number; running: boolean }) {
  const enabled = usePhoneMotion();
  const output = useRef<HTMLSpanElement>(null);
  const current = useRef(0);
  const started = useRef(false);
  useLayoutEffect(() => {
    const el = output.current;
    if (!enabled || !el) return;
    if (!running) {
      if (started.current) current.current = to;
      el.textContent = String(to);
      return;
    }
    started.current = true;
    const controls = animate(current.current, to, {
      duration: 0.32,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (value) => {
        current.current = value;
        el.textContent = String(Math.round(value));
      },
    });
    return () => controls.stop();
  }, [enabled, running, to]);
  if (!enabled) return <>{to}</>;
  return (
    <span className="phone-count">
      <span className="sr-only">{to}</span>
      <span aria-hidden="true" ref={output}>
        {to}
      </span>
    </span>
  );
}
