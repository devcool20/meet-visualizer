import { useEffect, useRef } from "react";
import { useMotionPrefs } from "../motion";
import type { Subject } from "./three/rigs";
import "./scene-illustration.css";

export function SceneIllustration({
  subject,
  active = true,
  anchor = false,
}: {
  subject: Subject;
  active?: boolean;
  anchor?: boolean;
}) {
  const host = useRef<HTMLSpanElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const { reduced } = useMotionPrefs();
  const playing = useRef(false);
  playing.current = active && !reduced && subject !== "proof";
  const scene = useRef<{ refresh(): void; dispose(): void }>();
  useEffect(() => {
    const element = host.current,
      target = canvas.current;
    if (!element || !target) return;
    let dead = false;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        void import("./three/scene")
          .then(({ attachScene }) => {
            if (!dead)
              scene.current = attachScene(
                element,
                target,
                subject,
                () => playing.current,
              );
          })
          .catch(() => {});
      },
      { rootMargin: "110px" },
    );
    near.observe(element);
    return () => {
      dead = true;
      near.disconnect();
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, [subject]);
  useEffect(() => {
    scene.current?.refresh();
  }, [active, reduced]);
  const hasStill = ["elephant", "bird", "monkey", "tortoise", "horn"].includes(
    subject,
  );
  return (
    <span ref={host} className="scene-illustration" aria-hidden="true">
      {hasStill && (
        <img
          className="scene-still"
          src={`/signal/sculptures/${subject}.webp`}
          alt=""
          loading="lazy"
          onLoad={() => {
            if (host.current) host.current.dataset.preview = "true";
          }}
        />
      )}
      <canvas ref={canvas} data-three-subject={subject} />
      {anchor && <i className="sculpture-bell" data-bell-three="" />}
    </span>
  );
}
