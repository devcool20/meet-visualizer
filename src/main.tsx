import { Appearance } from "./app/components/Appearance";
import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Routes, Route, useLocation, useNavigate } from "react-router";
import { ClerkProvider } from "@clerk/react";
import { AuthProvider, ProtectedRoute, useAuth } from "./app/auth/AuthContext";
import { ClerkAuthBridge } from "./app/auth/ClerkAuthBridge";
import { isDemoSession } from "./lib/demo-session";
import {
  identifyAnalyticsUser,
  resetAnalytics,
  scheduleAnalyticsInit,
  trackEvent,
  trackPageView,
} from "./lib/analytics-runtime";
import { MotionProvider } from "./app/motion";
import { apiBaseUrl, clerkPublishableKey, isAccountAuthEnabled, isClerkEnabled, isGuestVaultEnabled } from "./lib/env";
import "@fontsource-variable/inter/index.css";
import "@fontsource/caveat/latin-600.css";
import "./styles/index.css";

// Preload only the requested route module while React and auth initialize.
const initialPath = location.pathname;
if (initialPath === "/" || initialPath === "") void import("./app/App");
else if (initialPath.startsWith("/meet/")) void import("./app/meet/MeetRoomPage");
else if (initialPath === "/meet") void import("./app/meet/MeetGatePage");
else if (initialPath.startsWith("/login") || initialPath.startsWith("/signup")) void import("./app/auth/EmailAccount");
else if (initialPath.startsWith("/dashboard")) {
  void import("./app/dashboard/DashboardShell");
  if (initialPath === "/dashboard/integrations") void import("./app/dashboard/IntegrationsPage");
  else if (initialPath === "/dashboard/settings") void import("./app/dashboard/SettingsPage");
  else if (initialPath === "/dashboard/account") void import("./app/dashboard/AccountPage");
  else void import("./app/dashboard/VaultsPage");
}

// Warm idle Render instance quietly after initial paint so cold-start never holds page load.
const engine = apiBaseUrl();
if (engine && ["/", "/meet"].includes(initialPath)) {
  const warmEngine = () => {
    void fetch(engine + "/health", { signal: AbortSignal.timeout(15000) }).catch(() => {});
  };
  if (document.readyState === "complete") window.setTimeout(warmEngine, 1200);
  else window.addEventListener("load", () => window.setTimeout(warmEngine, 1200), { once: true });
}
const accountsEnabled = isAccountAuthEnabled();
const clerkKey = clerkPublishableKey();
scheduleAnalyticsInit();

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
      // Preload vaults + first vault documents once in background outside active meeting rooms.
      const inActiveCallRoom =
        /^\/meet\/[^/]+/.test(location.pathname) ||
        location.pathname === "/meet-addon" ||
        location.pathname === "/meet-app";
      if (!inActiveCallRoom && preloadedOwnerRef.current !== ownerId) {
        preloadedOwnerRef.current = ownerId;
        const timer = window.setTimeout(() => {
          void import("./lib/vaults")
            .then(({ preloadVaultsAndFirstDocs }) => preloadVaultsAndFirstDocs(ownerId, getAccessToken))
            .catch(() => {});
        }, location.pathname.startsWith("/dashboard") ? 0 : 350);
        return () => window.clearTimeout(timer);
      }
      return;
    }
    if (status === "signed-out") {
      preloadedOwnerRef.current = null;
      if (identifiedRef.current !== null) {
        identifiedRef.current = null;
        resetAnalytics();
      }
    }
  }, [status, session, getAccessToken, location.pathname]);

  return null;
}

const App = lazy(() => import("./app/App"));
const EmailAccount = lazy(() => import("./app/auth/EmailAccount"));
const MeetGatePage = lazy(() => import("./app/meet/MeetGatePage"));
const DashboardShell = lazy(() =>
  import("./app/dashboard/DashboardShell").then((m) => ({ default: m.DashboardShell })),
);
const SharedDashboard = lazy(() => import("./app/dashboard/SharedDashboard"));
const VaultsPage = lazy(() => import("./app/dashboard/VaultsPage"));
const IntegrationsPage = lazy(() => import("./app/dashboard/IntegrationsPage"));
const SettingsPage = lazy(() => import("./app/dashboard/SettingsPage"));
const AccountPage = lazy(() => import("./app/dashboard/AccountPage"));
const DocsPage = lazy(() => import("./app/DocsPage"));
const HelpPage = lazy(() => import("./app/HelpPage"));
const SignUpPage = lazy(() => import("./app/auth/SignUpPage"));
const WelcomePage = lazy(() => import("./app/onboarding/WelcomePage"));
const RehearsePage = lazy(() => import("./app/onboarding/RehearsePage"));
const NotionInterstitialPage = lazy(() => import("./app/onboarding/NotionInterstitialPage"));
const MeetAddonApp = lazy(() => import("./app/meet-addon/MeetAddonApp"));
const StudioPage = lazy(() => import("./app/studio/StudioPage"));
const VirtualCamDashboard = lazy(() =>
  import("./app/virtualcam/VirtualCamDashboard").then((m) => ({ default: m.VirtualCamDashboard })),
);

// Orumi's own meeting platform. Deliberately NOT behind ProtectedRoute:
// the landing nav's "Join Meet" is a stranger-facing entry point, and requiring
// an account before someone can see what the product is would defeat it.
const MeetingEndedPage = lazy(() => import("./app/meet/MeetingEndedPage"));
const MeetRoomPage = lazy(() => import("./app/meet/MeetRoomPage"));

/**
 * Route-level fallback. Matches the brand canvas so navigating between lazy
 * routes never flashes white or collapses to a bare "Loading…" string.
 */
function RouteFallback() {
  return (
    <div
     className="route-loading"
      role="status"
      aria-label="Loading"
    >
      <span className="route-loading-label">
        <span className="relative flex size-1.5">
          <span
           className="absolute inset-0 rounded-full bg-[#73549d]"
            style={{ animation: "pulse-ring 1.8s cubic-bezier(0.16,1,0.3,1) infinite" }}
          />
          <span className="relative size-1.5 rounded-full bg-[#73549d]" />
        </span>
        Loading
      </span>
    </div>
  );
}

function DashboardLayout() {
  const shell = (
    <Suspense fallback={<RouteFallback />}>
      <DashboardShell>
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
  if (!accountsEnabled) return shell;
  return <ProtectedRoute>{shell}</ProtectedRoute>;
}

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Appearance />
    <RootAuthProvider>
      <AnalyticsBridge />
      <MotionProvider>
        <Routes>
          <Route path="/" element={<Page><App /></Page>} />
          <Route path="/docs" element={<Page><DocsPage /></Page>} />
          <Route path="/help" element={<Page><HelpPage /></Page>} />
          <Route path="/signup/*" element={accountsEnabled ? <Page><EmailAccount mode="signup" /></Page> : <Navigate to="/dashboard" replace />} />
          <Route path="/login/*" element={accountsEnabled ? <Page><EmailAccount mode="login" /></Page> : <Navigate to="/dashboard" replace />} />
          <Route path="/forgot-password" element={accountsEnabled ? <Page><EmailAccount mode="forgot" /></Page> : <Navigate to="/dashboard" replace />} />
          <Route path="/reset-password" element={accountsEnabled ? <Page><EmailAccount mode="reset" /></Page> : <Navigate to="/dashboard" replace />} />
          <Route path="/signup/google" element={accountsEnabled ? (isClerkEnabled() ? <Navigate to="/signup" replace /> : <Page><SignUpPage /></Page>) : <Navigate to="/dashboard" replace />} />
          <Route path="/meet-addon" element={<Page><MeetAddonApp /></Page>} />
          <Route path="/meet-app" element={<Page><MeetAddonApp /></Page>} />
          <Route path="/studio" element={<Page><StudioPage /></Page>} />
          <Route path="/virtualcam" element={<Page><VirtualCamDashboard /></Page>} />
          <Route path="/meet" element={<Page><MeetGatePage /></Page>} />
          <Route path="/meet/ended" element={<Page><MeetingEndedPage /></Page>} />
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
            path="/rehearse"
            element={
              // Deliberately NOT behind ProtectedRoute. The landing hero's primary
              // CTA is "Rehearse", so a signed-out visitor clicking it must land
              // here rather than be bounced to /signup.
              <Page><RehearsePage /></Page>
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

          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={accountsEnabled || isGuestVaultEnabled() ? <VaultsPage /> : <SharedDashboard />} />
            <Route path="cards/*" element={<Navigate to="/dashboard" replace />} />
            <Route path="review" element={<Navigate to="/dashboard" replace />} />
            <Route path="integrations" element={accountsEnabled ? <IntegrationsPage /> : <Navigate to="/dashboard" replace />} />
            <Route path="settings" element={accountsEnabled ? <SettingsPage /> : <Navigate to="/dashboard" replace />} />
            <Route path="activity" element={<Navigate to="/dashboard" replace />} />
            <Route path="account" element={accountsEnabled ? <AccountPage /> : <Navigate to="/dashboard" replace />} />
          </Route>
        </Routes>
      </MotionProvider>
    </RootAuthProvider>
  </BrowserRouter>,
);
