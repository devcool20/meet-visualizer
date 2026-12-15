/**
 * The shared surface and typography layer.
 *
 * Every screen in the product composes from these, which is what makes the
 * landing page, the dashboard, and the onboarding funnel read as one design
 * rather than four. Tokens live in `src/styles/theme.css`; nothing here
 * hardcodes a brand colour.
 */
import { type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "motion/react";
import { cn } from "@/app/components/ui/utils";
import { EASE, DURATION, revealTransition, useReducedMotion } from "@/app/motion";
import {
  Display,
  Eyebrow,
  Surface,
  Accent,
  Prose,
  Telemetry,
  Action,
  ActionLink,
  Wordmark,
  Pill,
  StatusDot,
  EmptyState,
  SkeletonRows,
  StatusMessage,
} from "./surface-primitives";

export {
  Display,
  Eyebrow,
  Surface,
  Accent,
  Prose,
  Telemetry,
  Action,
  ActionLink,
  Wordmark,
  Pill,
  StatusDot,
  EmptyState,
  SkeletonRows,
  StatusMessage,
};

/** Section heading — the same family as `Display`, one step down. */
export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "left",
  size = "md",
  children,
  className,
  headingClassName,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  align?: "left" | "center";
  size?: "sm" | "md" | "lg";
  children?: ReactNode;
  className?: string;
  headingClassName?: string;
}) {
  return (
    <div className={cn(align === "center" && "text-center", className)}>
      {eyebrow && (
        <Reveal delay={0}>
          <Eyebrow className="mb-4">{eyebrow}</Eyebrow>
        </Reveal>
      )}
      <Reveal delay={0.06}>
        <Display size={size} align={align} className={headingClassName}>
          {title}
        </Display>
      </Reveal>
      {description && (
        <Reveal delay={0.12}>
          <p
            className={cn(
              "mt-5 text-[0.9375rem] leading-relaxed text-muted-foreground",
              align === "center" && "mx-auto max-w-2xl",
              !align || align === "left" ? "max-w-[var(--measure)]" : "",
            )}
          >
            {description}
          </p>
        </Reveal>
      )}
      {children}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Motion
   ──────────────────────────────────────────────────────────────────────── */

/**
 * Scroll-triggered entrance. Fires once, on a negative bottom margin so it
 * completes slightly before the element reaches the fold.
 */
export function Reveal({
  children,
  delay = 0,
  y = 20,
  className,
  ...props
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
} & Omit<HTMLMotionProps<"div">, "children">) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? { opacity: 1 } : { opacity: 0, y, filter: "blur(5px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-12% 0px -8% 0px" }}
      transition={revealTransition(reduced, delay)}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/** Parent that staggers `RevealItem` children. */
export function RevealGroup({
  children,
  className,
  stagger = 0.07,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  stagger?: number;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: "-10% 0px" }}
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: reduced ? 0 : stagger, delayChildren: delay },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function RevealItem({
  children,
  className,
  y = 18,
  ...props
}: {
  children: ReactNode;
  className?: string;
  y?: number;
} & Omit<HTMLMotionProps<"div">, "children">) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      variants={{
        hidden: reduced ? { opacity: 1 } : { opacity: 0, y },
        visible: {
          opacity: 1,
          y: 0,
          transition: reduced
            ? { duration: 0.01 }
            : { duration: DURATION.base, ease: EASE },
        },
      }}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Ambient background
   ──────────────────────────────────────────────────────────────────────── */

/**
 * The subtle depth layer used behind light content pages — a masked hairline
 * grid plus three very slowly drifting warm blobs. `aria-hidden`; purely
 * decorative; inert when motion is reduced.
 */
const BLOBS = [
  { top: "-12%", left: "8%", size: 520, delay: 0 },
  { top: "18%", left: "62%", size: 420, delay: 7 },
  { top: "64%", left: "38%", size: 480, delay: 14 },
] as const;

export function AmbientBackground({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    >
      <div
       className="absolute inset-0 opacity-[0.55]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(26,21,18,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(26,21,18,0.045) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage:
            "radial-gradient(ellipse 90% 60% at 50% 0%, #000 20%, transparent 75%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 90% 60% at 50% 0%, #000 20%, transparent 75%)",
        }}
      />
      {BLOBS.map((blob) => (
        <motion.div
          key={blob.size}
         className="absolute rounded-full blur-[110px]"
          style={{
            top: blob.top,
            left: blob.left,
            width: blob.size,
            height: blob.size,
            background:
              "radial-gradient(circle, rgba(251,133,0,0.14) 0%, rgba(251,133,0,0.05) 45%, transparent 70%)",
          }}
          animate={
            reduced
              ? undefined
              : { x: [0, 40, -24, 0], y: [0, -28, 22, 0], scale: [1, 1.08, 0.96, 1] }
          }
          transition={{
            duration: 34,
            repeat: Infinity,
            ease: "easeInOut",
            delay: blob.delay,
          }}
        />
      ))}
    </div>
  );
}
