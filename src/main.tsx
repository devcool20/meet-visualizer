import MeetingEndedPageView from "./app/meet/MeetingEndedPage";
import LegalPage from './app/LegalPage';
import { Appearance } from "./app/components/Appearance";
import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Routes, Route, useLocation, useNavigate } from "react-router";
import { ClerkProvider } from "@clerk/react";
import App from "./app/App";
import EmailAccount from "./app/auth/EmailAccount";
import MeetGatePage from "./app/meet/MeetGatePage";
import MeetRoomPage from "./app/meet/MeetRoomPage";
import { RouteErrorBoundary } from "./app/components/RouteErrorBoundary";
import { DashboardShell } from "./app/dashboard/DashboardShell";
import SharedDashboard from "./app/dashboard/SharedDashboard";
import VaultsPage from "./app/dashboard/VaultsPage";
import SavedMeetingsPage from "./app/dashboard/SavedMeetingsPage";
import IntegrationsPage from "./app/dashboard/IntegrationsPage";
import SettingsPage from "./app/dashboard/SettingsPage";
import AccountPage from "./app/dashboard/AccountPage";
import { AuthProvider, ProtectedRoute, useAuth } from "./app/auth/AuthContext";
import { ClerkAuthBridge } from "./app/auth/ClerkAuthBridge";
import { isDemoSession } from "./lib/auth";
import { identifyAnalyticsUser, initAnalytics, resetAnalytics, trackEvent, trackPageView } from "./lib/analytics";
import { preloadVaultsAndFirstDocs } from "./lib/vaults";
import { MotionProvider } from "./app/motion";
import { apiBaseUrl, clerkPublishableKey, isAccountAuthEnabled, isClerkEnabled, isGuestVaultEnabled } from "./lib/env";
import "@fontsource-variable/inter/index.css";
import "@fontsource/caveat/latin-600.css";
import "./styles/index.css";
import "./styles/workspace.css";

// One early, non-blocking request. No polling to keep idle instances alive.
const engine = apiBaseUrl();
if (engine && ['/', '/meet'].includes(location.pathname)) {
  void fetch(engine + '/health', {signal:AbortSignal.timeout(45000)}).catch(() => {});
}
const accountsEnabled = isAccountAuthEnabled();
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

const DocsPage = lazy(() => import("./app/DocsPage"));
const HelpPage = lazy(() => import("./app/HelpPage"));
const SignUpPage = lazy(() => import("./app/auth/SignUpPage"));
const WelcomePage = lazy(() => import("./app/onboarding/WelcomePage"));
const NotionInterstitialPage = lazy(() => import("./app/onboarding/NotionInterstitialPage"));
const MeetAddonApp = lazy(() => import("./app/meet-addon/MeetAddonApp"));
const StudioPage = lazy(() => import("./app/studio/StudioPage"));

// Orumi's own meeting platform. Deliberately NOT behind ProtectedRoute:
// the landing nav's "Join Meet" is a stranger-facing entry point, and requiring
// an account before someone can see what the product is would defeat it.
// MeetRoomPage is imported eagerly so /meet -> /meet/:code never hits a lazy chunk white screen.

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

function DashboardLayout({ children }: { children: React.ReactNode }) {
  if (!accountsEnabled) return <DashboardShell>{children}</DashboardShell>;
  return (
    <ProtectedRoute>
      <DashboardShell>{children}</DashboardShell>
    </ProtectedRoute>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

function AppRoutes() {
  const location = useLocation();
  return (
    <RouteErrorBoundary resetKey={location.pathname}>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/docs" element={<Page><DocsPage /></Page>} />
        <Route path="/help" element={<Page><HelpPage /></Page>} />
        <Route path="/privacy" element={<Page><LegalPage kind="privacy" /></Page>} />
        <Route path="/terms" element={<Page><LegalPage kind="terms" /></Page>} />
        <Route path="/signup/*" element={accountsEnabled ? <EmailAccount mode="signup" /> : <Navigate to="/dashboard" replace />} />
        <Route path="/login/*" element={accountsEnabled ? <EmailAccount mode="login" /> : <Navigate to="/dashboard" replace />} />
        <Route path="/forgot-password" element={accountsEnabled ? <EmailAccount mode="forgot" /> : <Navigate to="/dashboard" replace />} />
        <Route path="/reset-password" element={accountsEnabled ? <EmailAccount mode="reset" /> : <Navigate to="/dashboard" replace />} />
        <Route path="/signup/google" element={accountsEnabled ? (isClerkEnabled() ? <Navigate to="/signup" replace /> : <Page><SignUpPage /></Page>) : <Navigate to="/dashboard" replace />} />
        <Route path="/meet-addon" element={<Page><MeetAddonApp /></Page>} />
        <Route path="/meet-app" element={<Page><MeetAddonApp /></Page>} />
        <Route path="/studio" element={<Page><StudioPage /></Page>} />
        <Route path="/meet" element={<MeetGatePage />} />
        <Route path="/meet/ended" element={<MeetingEndedPageView />} />
        <Route path="/meet/:code" element={<MeetRoomPage />} />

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

        <Route path="/dashboard" element={<DashboardLayout>{accountsEnabled || isGuestVaultEnabled() ? <VaultsPage /> : <SharedDashboard />}</DashboardLayout>} />
        <Route path="/dashboard/cards/*" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/review" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/saved" element={accountsEnabled || isGuestVaultEnabled() ? <DashboardLayout><SavedMeetingsPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/integrations" element={accountsEnabled ? <DashboardLayout><IntegrationsPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/settings" element={accountsEnabled ? <DashboardLayout><SettingsPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/activity" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard/account" element={accountsEnabled ? <DashboardLayout><AccountPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
      </Routes>
    </RouteErrorBoundary>
  );
}

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Appearance />
    <RootAuthProvider>
      <AnalyticsBridge />
      <MotionProvider>
        <AppRoutes />
      </MotionProvider>
    </RootAuthProvider>
  </BrowserRouter>,
);
