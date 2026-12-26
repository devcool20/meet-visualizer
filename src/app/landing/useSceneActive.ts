import { useEffect, useRef, useState } from "react";
import { useMotionPrefs } from "../motion";
export function useSceneActive<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  const [seen, setSeen] = useState(false);
  const [foreground, setForeground] = useState(() => typeof document !== "undefined" && !document.hidden);
  const { reduced } = useMotionPrefs();
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
      if (entry.isIntersecting) setSeen(true);
    });
    if (ref.current) observer.observe(ref.current);
    const update = () => setForeground(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return { ref, active: visible && foreground && !reduced, visible: visible && foreground, seen };
}
