/**
 * Lightweight structural surfaces, typography, buttons, badges, and status UI.
 * Kept free of `motion/react` so core app routes stay small.
 */
import { forwardRef, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { cn } from "@/app/components/ui/utils";

type Tone = "default" | "strong" | "flat" | "outline" | "brand" | "danger";

const TONE_SURFACE: Record<Tone, string> = {
  default: "glass",
  strong: "glass-strong",
  flat: "bg-background-sunken border border-border",
  outline: "border border-border bg-transparent",
  brand: "bg-warning-surface border border-warning-border",
  danger: "bg-destructive-surface border border-destructive-border",
};

type SurfaceProps = React.ComponentProps<"div"> & {
  tone?: Tone;
  radius?: "sm" | "md" | "card" | "panel";
  interactive?: boolean;
};

const RADIUS: Record<NonNullable<SurfaceProps["radius"]>, string> = {
  sm: "rounded-lg",
  md: "rounded-xl",
  card: "rounded-card",
  panel: "rounded-panel",
};

export const Surface = forwardRef<HTMLDivElement, SurfaceProps>(function Surface(
  { tone = "default", radius = "card", interactive = false, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        TONE_SURFACE[tone],
        RADIUS[radius],
        interactive && "interactive interactive-lift cursor-pointer",
        className,
      )}
      {...props}
    />
  );
});

export function Eyebrow({
  children,
  className,
  as: Tag = "p",
}: {
  children: ReactNode;
  className?: string;
  as?: "p" | "span" | "div";
}) {
  return <Tag className={cn("eyebrow", className)}>{children}</Tag>;
}

export function Display({
  children,
  size = "lg",
  className,
  align = "left",
}: {
  children: ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "hero";
  align?: "left" | "center";
  className?: string;
}) {
  const scale = {
    sm: "clamp(1.5rem, 2.2vw, 1.875rem)",
    md: "clamp(1.75rem, 2.8vw, 2.375rem)",
    lg: "clamp(2rem, 3.4vw, 2.75rem)",
    xl: "clamp(2.25rem, 4.2vw, 3.5rem)",
    hero: "clamp(2.5rem, 6.4vw, 5rem)",
  }[size];

  return (
    <h1
      className={cn(
        "font-serif font-light tracking-[-0.025em] leading-[1.08] text-balance",
        align === "center" && "text-center",
        className,
      )}
      style={{ fontSize: scale }}
    >
      {children}
    </h1>
  );
}

export function Accent({ children }: { children: ReactNode }) {
  return <span className="text-brand">{children}</span>;
}

export function Prose({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("prose-body text-[0.9375rem]", className)}>{children}</div>;
}

export function Telemetry({
  children,
  className,
  as: Tag = "span",
}: {
  children: ReactNode;
  className?: string;
  as?: "span" | "code" | "div" | "p";
}) {
  return <Tag className={cn("telemetry", className)}>{children}</Tag>;
}

type ActionProps = {
  children: ReactNode;
  to?: string;
  href?: string;
  onClick?: () => void;
  className?: string;
  variant?: "primary" | "brand" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  trailingArrow?: boolean;
  disabled?: boolean;
  external?: boolean;
  "aria-label"?: string;
};

const ACTION_VARIANT = {
  primary:
    "bg-primary text-primary-foreground shadow-lifted hover:bg-primary-hover hover:shadow-brand",
  brand:
    "bg-brand text-white shadow-brand hover:bg-brand-hover hover:shadow-brand-lg",
  outline:
    "border border-border-strong bg-transparent text-foreground hover:bg-accent hover:border-foreground/20",
  ghost: "bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
  danger: "border border-destructive-border bg-destructive-surface text-destructive hover:bg-destructive/10",
} as const;

const ACTION_SIZE = {
  sm: "px-4 py-2 text-[0.8125rem]",
  md: "px-5 py-2.5 text-sm",
  lg: "px-7 py-3.5 text-[0.9375rem]",
} as const;

export function Action({
  children,
  to,
  href,
  onClick,
  className,
  variant = "primary",
  size = "md",
  trailingArrow = false,
  disabled,
  external,
  ...rest
}: ActionProps) {
  const classes = cn(
    "group inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap select-none",
    "transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]",
    "hover:brightness-95 active:brightness-90",
    "disabled:pointer-events-none disabled:opacity-45",
    ACTION_VARIANT[variant],
    ACTION_SIZE[size],
    className,
  );

  const inner = (
    <>
      {children}
      {trailingArrow && (
        <ArrowRight
          className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
          strokeWidth={2}
          aria-hidden
        />
      )}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {inner}
      </Link>
    );
  }

  if (href) {
    const isExternal = external ?? href.startsWith("http");
    return (
      <a
        href={href}
        className={classes}
        {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        {...rest}
      >
        {inner}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} disabled={disabled} className={classes} {...rest}>
      {inner}
    </button>
  );
}

export function ActionLink({
  children,
  to,
  href,
  className,
  ...rest
}: {
  children: ReactNode;
  to?: string;
  href?: string;
  className?: string;
  trailingArrow?: boolean;
  onClick?: () => void;
}) {
  const classes = cn(
    "group inline-flex items-center gap-1.5 text-sm text-muted-foreground",
    "transition-colors duration-200 hover:text-foreground",
    className,
  );
  const inner = (
    <>
      {children}
      <ArrowRight
        className="size-3.5 transition-transform duration-200 group-hover:translate-x-1"
        strokeWidth={2}
        aria-hidden
      />
    </>
  );
  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {inner}
      </Link>
    );
  }
  return (
    <a href={href} className={classes} {...rest}>
      {inner}
    </a>
  );
}

export function Wordmark({
  className,
  size = "md",
  as: Tag = "span",
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
  as?: "span" | "div";
}) {
  const scale = { sm: "1.125rem", md: "1.35rem", lg: "1.6rem" }[size];
  return (
    <Tag
      className={cn("font-serif font-medium tracking-tight leading-none", className)}
      style={{ fontSize: scale }}
    >
      Orumi
    </Tag>
  );
}

export function Pill({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "brand" | "success" | "danger";
  className?: string;
}) {
  const tones = {
    neutral: "bg-accent text-muted-foreground",
    brand: "bg-warning-surface text-brand-ink",
    success: "bg-success-surface text-success",
    danger: "bg-destructive-surface text-destructive",
  }[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1",
        "font-mono text-[0.625rem] font-medium uppercase tracking-[0.1em]",
        tones,
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusDot({
  tone,
  pulse = false,
  className,
}: {
  tone: "neutral" | "brand" | "success" | "danger";
  pulse?: boolean;
  className?: string;
}) {
  const colors = {
    neutral: "bg-muted-foreground-subtle",
    brand: "bg-brand",
    success: "bg-success",
    danger: "bg-destructive",
  }[tone];
  return (
    <span className={cn("relative flex size-1.5 shrink-0", className)} aria-hidden>
      {pulse && (
        <span
          className={cn("absolute inset-0 rounded-full opacity-60", colors)}
          style={{ animation: "pulse-ring 2s cubic-bezier(0.16,1,0.3,1) infinite" }}
        />
      )}
      <span className={cn("relative size-1.5 rounded-full", colors)} />
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Surface tone="outline" className={cn("px-8 py-12 text-center", className)}>
      <div className="mx-auto flex max-w-sm flex-col items-center gap-3">
        {icon && (
          <div
            className="mb-1 flex size-10 items-center justify-center rounded-full bg-accent text-muted-foreground"
            aria-hidden
          >
            {icon}
          </div>
        )}
        <p className="font-serif text-lg font-normal text-foreground">{title}</p>
        {description && (
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
        {action && <div className="mt-2">{action}</div>}
      </div>
    </Surface>
  );
}

export function SkeletonRows({ count = 3, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("space-y-3", className)} role="status" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <Surface key={i} className="p-5">
          <div className="space-y-2.5">
            <div className="h-3 w-1/3 animate-pulse rounded-full bg-accent" />
            <div className="h-2.5 w-4/5 animate-pulse rounded-full bg-accent/70" />
          </div>
        </Surface>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function StatusMessage({
  tone,
  children,
  className,
}: {
  tone: "success" | "danger" | "neutral" | "warning";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    success: "bg-success-surface border-success-border text-success",
    danger: "bg-destructive-surface border-destructive-border text-destructive",
    warning: "bg-warning-surface border-warning-border text-brand-ink",
    neutral: "border border-border bg-accent/50 text-muted-foreground",
  }[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm", tones, className)}
    >
      <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-current opacity-70" />
      <span className="leading-relaxed">{children}</span>
    </div>
  );
}
