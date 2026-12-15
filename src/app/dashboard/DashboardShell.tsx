import { SpringRail } from '@/app/components/SpringRail';
import { ThemeToggle } from "../components/Appearance";
import "./dashboard-shell.css";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { Archive, Mic } from "@/app/components/InkIcons";
import { Plug, Activity, Settings, User, LogOut, Menu, X } from "lucide-react";
import { hasChromeRuntime, probeExtensionPresence } from "@/lib/extension";
import { isAccountAuthEnabled, isMockMode } from "@/lib/env";
import { useAuth } from "@/app/auth/AuthContext";
import { getApiClient } from "@/lib/api";
import { isDemoSession } from "@/lib/auth";
import { useSetupStatus } from "@/app/hooks/useSetupStatus";
import { SetupChecklist } from "@/app/onboarding/SetupChecklist";
import { Pill, StatusDot, StatusMessage } from "@/app/components/primitives";
import { useActionFeedback } from "@/app/hooks/useActionFeedback";
import { cn } from "@/app/components/ui/utils";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Vaults", icon: Archive },
  { to: "/dashboard/integrations", label: "Integrations", icon: Plug },
  { to: "/rehearse", label: "Rehearse", icon: Mic },
  { to: "/dashboard/activity", label: "Activity", icon: Activity },
  { to: "/dashboard/settings", label: "Settings", icon: Settings },
] as const;

export function DashboardShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const accountsEnabled = isAccountAuthEnabled();
  const { signOut, status, session, getAccessToken } = useAuth();
  const signOutAction = useActionFeedback();
  const [extensionPresent, setExtensionPresent] = useState<boolean | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const { signals, loading } = useSetupStatus(accountsEnabled);
  const bootstrappedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!accountsEnabled || status !== "signed-in" || !session || isDemoSession(session)) return;
    if (bootstrappedRef.current === session.user.id) return;
    bootstrappedRef.current = session.user.id;
    void getApiClient(getAccessToken).bootstrap().catch(() => {});
  }, [accountsEnabled, status, session, getAccessToken]);

  useEffect(() => {
    if (!hasChromeRuntime()) {
      setExtensionPresent(false);
      return;
    }
    let cancelled = false;
    probeExtensionPresence().then((present) => {
      if (!cancelled) setExtensionPresent(present);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setMenuOpen(false), [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const controls = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('a[href],button') ?? []);
    controls()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
      if (event.key !== 'Tab') return;
      const items = [menuButtonRef.current, ...controls()].filter((item): item is HTMLElement => Boolean(item));
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) { event.preventDefault(); items.at(-1)?.focus(); }
      else if (!event.shiftKey && (index < 0 || index === items.length - 1)) { event.preventDefault(); items[0]?.focus(); }
    };
    const desktop = window.matchMedia('(min-width: 1024px)');
    const resize = () => { if (desktop.matches) setMenuOpen(false); };
    desktop.addEventListener('change', resize);
    window.addEventListener('keydown', onKey);
    return () => { desktop.removeEventListener('change', resize); window.removeEventListener('keydown', onKey); menuButtonRef.current?.focus(); };
  }, [menuOpen]);

  const statusTone =
    extensionPresent === null ? "neutral" : extensionPresent ? "success" : "neutral";

  const nav = (
    <nav aria-label="Dashboard" className="dashboard-nav flex flex-col gap-0.5"><SpringRail/>
      {NAV_ITEMS.filter(item => accountsEnabled || ["/dashboard", "/rehearse"].includes(item.to)).map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/dashboard'}
          className={({ isActive }) =>
            cn(
              "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-200",
              isActive
                ? "bg-accent font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )
          }
        >
          {({ isActive }) => (
            <>
              {/* Active rule — a positional cue that survives a colour-blind read. */}
              <span
                aria-hidden
                className={cn(
                  "absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-r-full bg-brand transition-opacity duration-200",
                  isActive ? "opacity-100" : "opacity-0",
                )}
              />
              <Icon className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="dashboard-shell flex min-h-screen w-full flex-col bg-background">
      {/* Skip link */}
      <a
        href="#dashboard-main"
       className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-5 focus:py-2.5 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>


      <aside className="dashboard-sidebar sticky top-0 z-40 hidden lg:flex">
        <div className="mb-8 flex items-center justify-between gap-2 px-1">
          <Link to="/" aria-label="Orumi home" className="transition-opacity hover:opacity-70">
            <span className="dashboard-wordmark">Orumi</span>
          </Link>
          {isMockMode() && <Pill tone="brand">Demo</Pill>}
        </div>

        {nav}
        <div className="workspace-actions">
          <ThemeToggle/>
          <Link className="ink-button" to="/meet">Open meeting room ↗</Link>
          {accountsEnabled && <div className="workspace-account">
            <NavLink
              to="/dashboard/account"
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-200",
                  isActive
                    ? "bg-accent font-medium text-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )
              }
            >
              <User className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
              Account
            </NavLink>
            <button
              type="button"
              disabled={signOutAction.pending !== null}
              onClick={() => signOutAction.run("sign-out", signOut, "Could not sign out. Try again.")}
             className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition-colors duration-200 hover:bg-accent/60 hover:text-foreground"
            >
              <LogOut className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
              Sign out
            </button>
          </div>}
        </div>
      </aside>

      {/* ── Mobile top bar ── */}
      <div className="workspace-mobile sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur-lg lg:hidden">
        <Link to="/" aria-label="Orumi home" className="transition-opacity hover:opacity-70">
          <span className="dashboard-wordmark">Orumi</span>
        </Link>
        <div className="ml-auto flex items-center gap-2"><ThemeToggle/><Link to="/meet" className="ink-button">Open room</Link></div>
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-controls="dashboard-drawer"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
         className="flex size-9 items-center justify-center rounded-lg text-foreground transition-colors duration-200 hover:bg-accent"
        >
          {menuOpen ? <X className="size-4.5" strokeWidth={2} /> : <Menu className="size-4.5" strokeWidth={2} />}
        </button>
      </div>

      {/* ── Mobile drawer ── */}
      {menuOpen && (
        <div
          ref={menuRef}
          id="dashboard-drawer"
         className="sticky top-[3.75rem] z-30 border-b border-border bg-background px-4 py-4 lg:hidden"
        >
          {nav}
          {accountsEnabled && <div className="mt-4 hairline-t flex flex-col gap-1 pt-3">
            <NavLink
              to="/dashboard/account"
             className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition-colors duration-200 hover:bg-accent/60 hover:text-foreground"
            >
              <User className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
              Account
            </NavLink>
            <button
              type="button"
              disabled={signOutAction.pending !== null}
              onClick={() => signOutAction.run("sign-out", signOut, "Could not sign out. Try again.")}
             className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition-colors duration-200 hover:bg-accent/60 hover:text-foreground"
            >
              <LogOut className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
              Sign out
            </button>
          </div>}
        </div>
      )}

      {/* ── Main ── */}
      <main id="dashboard-main" className="min-w-0 flex-1 px-[var(--gutter)] py-8 lg:py-10">
        <div className="mx-auto w-full max-w-5xl">
          {signOutAction.error && <StatusMessage tone="danger" className="mb-6">{signOutAction.error}</StatusMessage>}
          {accountsEnabled && !loading && <SetupChecklist signals={signals} />}
          {children}
          <div
           className="flex items-center gap-2.5 rounded-lg bg-accent/60 px-3 py-2.5"
            data-testid="extension-status-chip"
            role="status"
            aria-live="polite"
          >
            <StatusDot tone={statusTone} pulse={extensionPresent === null} />
            <span className="text-xs leading-tight text-muted-foreground">
              {extensionPresent === null && "Checking extension…"}
              {extensionPresent === true && "Extension connected"}
              {extensionPresent === false && "Extension optional"}
            </span>
          </div>


        </div>
      </main>
    </div>
  );
}
