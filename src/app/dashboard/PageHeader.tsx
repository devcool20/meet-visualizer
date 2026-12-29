/**
 * A page header for every authenticated screen.
 *
 * The dashboard previously had nine different header treatments — a bare
 * `h1`, an `h1` plus a stray uppercase label, an `h1` plus a sentence. This is
 * the single one, so moving between dashboard pages keeps your bearings.
 */
import { type ReactNode } from "react";

import { cn } from "@/app/components/ui/utils";

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "dashboard-page-header flex flex-col gap-5 workspace-title text-foreground sm:flex-row sm:flex-wrap sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 flex-1 break-words sm:basis-64">
        {eyebrow && <p className="mb-2 text-xs font-medium tracking-[0.04em] text-[var(--signal-violet)]">{eyebrow}</p>}
        <h1 className="text-[clamp(1.75rem,3.4vw,2.375rem)] font-semibold leading-[1.1] tracking-[-0.035em]">{title}</h1>
        {description && (
          <p className="mt-2.5 max-w-[var(--measure)] text-[0.9375rem] leading-[1.58] text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
