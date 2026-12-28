import { BlurText } from "./MobileMotion";
import type { ReactNode } from "react";

/** Keep the light in the letterforms, including headings split over two lines. */
export function InkHeading({ as: Tag = "h2", id, children }: {
  as?: "h1" | "h2"; id?: string; children: ReactNode;
}) {
  return <Tag id={id} className="ink-light" onPointerMove={event => {
    const heading = event.currentTarget;
    const rect = heading.getBoundingClientRect();
    heading.style.setProperty("--ink-x", event.clientX - rect.left + "px");
    heading.style.setProperty("--ink-y", event.clientY - rect.top + "px");
    heading.dataset.lit = "true";
  }} onPointerLeave={event => delete event.currentTarget.dataset.lit}
    onPointerCancel={event => delete event.currentTarget.dataset.lit}>
    {Tag === "h2" ? <BlurText>{children}</BlurText> : children}
  </Tag>;
}
