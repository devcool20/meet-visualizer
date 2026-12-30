import { Appearance } from "./app/components/Appearance";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, Routes, Route, useLocation, useNavigate } from "react-router";
import { ClerkProvider } from "@clerk/react";
import App from "./app/App";
import { TooltipProvider } from "./app/components/ui/tooltip";
import { RouteErrorBoundary } from "./app/components/RouteErrorBoundary";
import { DashboardShell } from "./app/dashboard/DashboardShell";
import { AuthProvider, ProtectedRoute, AuthContext, useAuth } from "./app/auth/AuthContext";
import { ClerkAuthBridge } from "./app/auth/ClerkAuthBridge";
import { dashboardPreviewAuth } from "./app/dashboard/preview-auth";
import { isDemoSession } from "./lib/auth";
import { identifyAnalyticsUser, initAnalytics, resetAnalytics, trackEvent, trackPageView } from "./lib/analytics";
import { preloadVaultsAndFirstDocs } from "./lib/vaults";
import { MotionProvider } from "./app/motion";
import MeetingEndedPageView from "./app/meet/MeetingEndedPage";
import MeetGatePage from "./app/meet/MeetGatePage";
import { apiBaseUrl, clerkPublishableKey, isAccountAuthEnabled, isClerkEnabled, isDashboardPreview, isGuestVaultEnabled } from "./lib/env";
import "./styles/index.css";
import "./styles/workspace.css";

// One early, non-blocking request. No polling to keep idle instances alive.
const engine = apiBaseUrl();
if (engine && typeof AbortSignal.timeout === "function" && ['/', '/meet'].includes(location.pathname)) {
  void fetch(engine + '/health', {signal:AbortSignal.timeout(45000)}).catch(() => {});
}
const accountsEnabled = isAccountAuthEnabled();
const dashboardPreview = isDashboardPreview();
const clerkKey = clerkPublishableKey();
initAnalytics();

function RootAuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  if (clerkKey) {
    return (
      <ClerkProvider
        publishableKey={clerkKey}
        routerPush={(to) => navigate(to)}
        routerReplace={(to) => navigate(to, { replace: true })}
        afterSignOutUrl="/"
        signInUrl="/login"
        signUpUrl="/signup"
        signInFallbackRedirectUrl="/dashboard"
        signUpFallbackRedirectUrl="/dashboard"
        appearance={{
          options: {
            unsafe_disableDevelopmentModeWarnings: true,
          },
        }}
        localization={{
          signIn: {
            start: {
              title: 'Sign in to Orumi',
            },
          },
        }}
      >
        <ClerkAuthBridge>{children}</ClerkAuthBridge>
      </ClerkProvider>
    );
  }
  return <AuthProvider>{children}</AuthProvider>;
}

function AnalyticsBridge() {
  const location = useLocation();
  const { status, session, getAccessToken } = useAuth();
  const identifiedRef = useRef<string | null>(null);
  const preloadedOwnerRef = useRef<string | null>(null);

  useEffect(() => {
    trackPageView(location.pathname, location.search);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (status === "signed-in" && session && !isDemoSession(session)) {
      const ownerId = session.user.id;
      if (identifiedRef.current !== ownerId) {
        identifiedRef.current = ownerId;
        identifyAnalyticsUser(session.user);
        const createdMs = session.user.createdAt ? Date.parse(session.user.createdAt) : NaN;
        const isFreshSignup = Number.isFinite(createdMs) && Date.now() - createdMs < 15 * 60_000;
        const trackedKey = `orumi.signup_tracked.${ownerId}`;
        try {
          if (isFreshSignup && !window.localStorage.getItem(trackedKey)) {
            window.localStorage.setItem(trackedKey, "1");
            trackEvent("signup_completed", { provider: session.user.provider ?? "clerk" });
          }
        } catch {
          if (isFreshSignup) {
            trackEvent("signup_completed", { provider: session.user.provider ?? "clerk" });
          }
        }
      }
      const isLiveRoomRoute =
        /^\/meet\/[^/]+/.test(location.pathname) ||
        location.pathname === "/meet-addon" ||
        location.pathname === "/meet-app";
      if (!isLiveRoomRoute && preloadedOwnerRef.current !== ownerId) {
        preloadedOwnerRef.current = ownerId;
        void preloadVaultsAndFirstDocs(ownerId, getAccessToken);
      }
      return;
    }
    if (status === "signed-out" && identifiedRef.current !== null) {
      identifiedRef.current = null;
      preloadedOwnerRef.current = null;
      resetAnalytics();
    } else if (status === "signed-out") {
      preloadedOwnerRef.current = null;
    }
  }, [status, session, getAccessToken, location.pathname]);

  return null;
}

// Reload once per 15s window if a freshly deployed build replaced a lazy chunk behind an open tab.
const CHUNK_RELOAD_WINDOW_MS = 15_000;
function shouldReloadForChunk(pathname: string): boolean {
  try {
    const key = "orumi:chunk-reload";
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const sep = raw.lastIndexOf(":");
      const prevPath = sep >= 0 ? raw.slice(0, sep) : raw;
      const prevAt = sep >= 0 ? Number(raw.slice(sep + 1)) : 0;
      if (prevPath === pathname && Date.now() - prevAt < CHUNK_RELOAD_WINDOW_MS) return false;
    }
    sessionStorage.setItem(key, `${pathname}:${Date.now()}`);
    return true;
  } catch {
    return false;
  }
}

window.addEventListener("vite:preloadError", (event) => {
  if (!shouldReloadForChunk(location.pathname)) return;
  event.preventDefault();
  location.reload();
});

const LegalPage = lazy(() => import("./app/LegalPage"));
const EmailAccount = lazy(() => import("./app/auth/EmailAccount"));
const MeetRoomPage = lazy(() => import("./app/meet/MeetRoomPage"));
const SharedDashboard = lazy(() => import("./app/dashboard/SharedDashboard"));
const VaultsPage = lazy(() => import("./app/dashboard/VaultsPage"));
const SavedMeetingsPage = lazy(() => import("./app/dashboard/SavedMeetingsPage"));
const IntegrationsPage = lazy(() => import("./app/dashboard/IntegrationsPage"));
const SettingsPage = lazy(() => import("./app/dashboard/SettingsPage"));
const AccountPage = lazy(() => import("./app/dashboard/AccountPage"));
const HelpPage = lazy(() => import("./app/HelpPage"));
const SignUpPage = lazy(() => import("./app/auth/SignUpPage"));
const WelcomePage = lazy(() => import("./app/onboarding/WelcomePage"));
const NotionInterstitialPage = lazy(() => import("./app/onboarding/NotionInterstitialPage"));
const MeetAddonApp = lazy(() => import("./app/meet-addon/MeetAddonApp"));
const StudioPage = lazy(() => import("./app/studio/StudioPage"));

// Orumi's own meeting platform. Deliberately NOT behind ProtectedRoute:
// the landing nav's "Join Meet" is a stranger-facing entry point, and requiring
// an account before someone can see what the product is would defeat it.


/**
 * Route-level fallback. Matches the brand canvas so navigating between lazy
 * routes never flashes white or collapses to a bare "Loading…" string.
 */
const ROUTE_LOAD_TIMEOUT_MS = 10_000;

function RouteFallback() {
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setStalled(true), ROUTE_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (stalled) {
    return (
      <main className="route-loading" role="alert">
        <div className="route-message">
          <h1>This page is taking longer than expected</h1>
          <p>A network hiccup or recent update may have interrupted loading. Reload to continue.</p>
          <div className="route-message-actions">
            <button type="button" className="ink-button" onClick={() => window.location.reload()}>
              Reload
            </button>
            <button type="button" className="snow-button" onClick={() => window.location.assign("/")}>
              Orumi home
            </button>
          </div>
        </div>
      </main>
    );
  }
  return (
    <div className="route-loading" role="status">
      <span className="route-loading-label">
        <span className="route-loading-dot" aria-hidden="true" />
        Loading
      </span>
    </div>
  );
}

function RouteNotFound() {
  return (
    <main className="route-loading">
      <div className="route-message">
        <h1>Page not found</h1>
        <p>Check the address or open Orumi to find what you need.</p>
        <div className="route-message-actions">
          <Link to="/" className="ink-button">Orumi home</Link>
          <Link to="/meet" className="snow-button">Meeting room</Link>
        </div>
      </div>
    </main>
  );
}

function DashboardLayout({ children }: { children: React.ReactNode }) {
  const content = <Page>{children}</Page>;
  if (dashboardPreview) {
    return <AuthContext.Provider value={dashboardPreviewAuth}><DashboardShell>{content}</DashboardShell></AuthContext.Provider>;
  }
  if (!accountsEnabled) return <DashboardShell>{content}</DashboardShell>;
  return (
    <ProtectedRoute>
      <DashboardShell>{content}</DashboardShell>
    </ProtectedRoute>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

function AppRoutes() {
  const location = useLocation();
  // Warm the live room while the visitor checks devices or enters a code.
  useEffect(() => {
    if (location.pathname === "/meet") void import("./app/meet/MeetRoomPage").catch(() => {});
  }, [location.pathname]);
  return (
    <RouteErrorBoundary resetKey={location.pathname}>
      <Page>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/docs" element={<Navigate to="/help" replace />} />
        <Route path="/help" element={<Page><HelpPage /></Page>} />
        <Route path="/privacy" element={<Page><LegalPage kind="privacy" /></Page>} />
        <Route path="/terms" element={<Page><LegalPage kind="terms" /></Page>} />
        <Route path="/signup/*" element={accountsEnabled ? <Page><EmailAccount mode="signup" /></Page> : <Navigate to="/dashboard" replace />} />
        <Route path="/login/*" element={accountsEnabled ? <Page><EmailAccount mode="login" /></Page> : <Navigate to="/dashboard" replace />} />
        <Route path="/forgot-password" element={accountsEnabled ? <Page><EmailAccount mode="forgot" /></Page> : <Navigate to="/dashboard" replace />} />
        <Route path="/reset-password" element={accountsEnabled ? <Page><EmailAccount mode="reset" /></Page> : <Navigate to="/dashboard" replace />} />
        <Route path="/signup/google" element={accountsEnabled ? (isClerkEnabled() ? <Navigate to="/signup" replace /> : <Page><SignUpPage /></Page>) : <Navigate to="/dashboard" replace />} />
        <Route path="/meet-addon" element={<Page><MeetAddonApp /></Page>} />
        <Route path="/meet-app" element={<Page><MeetAddonApp /></Page>} />
        <Route path="/studio" element={<Page><StudioPage /></Page>} />
        <Route path="/meet" element={<MeetGatePage />} />
        <Route path="/meet/ended" element={<MeetingEndedPageView />} />
        <Route path="/meet/:code" element={<Page><MeetRoomPage /></Page>} />

        <Route
          path="/welcome"
          element={
            <ProtectedRoute>
              <Page><WelcomePage /></Page>
            </ProtectedRoute>
          }
        />
        <Route
          path="/notion-connect"
          element={
            <ProtectedRoute>
              <Page><NotionInterstitialPage /></Page>
            </ProtectedRoute>
          }
        />

        <Route path="/dashboard" element={<DashboardLayout>{accountsEnabled || dashboardPreview || isGuestVaultEnabled() ? <VaultsPage /> : <SharedDashboard />}</DashboardLayout>} />
        <Route path="/dashboard/cards/*" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/review" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/saved" element={accountsEnabled || dashboardPreview || isGuestVaultEnabled() ? <DashboardLayout><SavedMeetingsPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/integrations" element={accountsEnabled || dashboardPreview ? <DashboardLayout><IntegrationsPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/settings" element={accountsEnabled || dashboardPreview ? <DashboardLayout><SettingsPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/activity" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/account" element={accountsEnabled || dashboardPreview ? <DashboardLayout><AccountPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
        <Route path="*" element={<RouteNotFound />} />
      </Routes>
      </Page>
    </RouteErrorBoundary>
  );
}

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Appearance />
    <RootAuthProvider>
      <AnalyticsBridge />
      <MotionProvider>
        <TooltipProvider>
          <AppRoutes />
        </TooltipProvider>
      </MotionProvider>
    </RootAuthProvider>
  </BrowserRouter>,
);
