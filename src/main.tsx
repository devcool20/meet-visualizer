import { Appearance } from "./app/components/Appearance";
import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Routes, Route, useLocation, useNavigate } from "react-router";
import { ClerkProvider } from "@clerk/react";
import App from "./app/App";
import EmailAccount from "./app/auth/EmailAccount";
import MeetGatePage from "./app/meet/MeetGatePage";
import { AuthProvider, ProtectedRoute, useAuth } from "./app/auth/AuthContext";
import { ClerkAuthBridge } from "./app/auth/ClerkAuthBridge";
import { isDemoSession } from "./lib/auth";
import { identifyAnalyticsUser, initAnalytics, resetAnalytics, trackEvent, trackPageView } from "./lib/analytics";
import { MotionProvider } from "./app/motion";
import { apiBaseUrl, clerkPublishableKey, isAccountAuthEnabled, isClerkEnabled, isGuestVaultEnabled } from "./lib/env";
import "@fontsource-variable/inter/index.css";
import "@fontsource/caveat/latin-600.css";
import "./styles/index.css";
import "./styles/workspace.css";

// Start the requested route while React and the appearance provider initialize,
// and warm dashboard chunks so post-login redirect transitions immediately.
if (location.pathname.startsWith('/meet/')) void import('./app/meet/MeetRoomPage');
if (location.pathname === '/dashboard') void import('./app/dashboard/VaultsPage');
queueMicrotask(() => {
  void import('./app/dashboard/DashboardShell');
  void import('./app/dashboard/VaultsPage');
});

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
  const { status, session } = useAuth();
  const identifiedRef = useRef<string | null>(null);

  useEffect(() => {
    trackPageView(location.pathname, location.search);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (status === "signed-in" && session && !isDemoSession(session)) {
      if (identifiedRef.current !== session.user.id) {
        identifiedRef.current = session.user.id;
        identifyAnalyticsUser(session.user);
        const createdMs = session.user.createdAt ? Date.parse(session.user.createdAt) : NaN;
        const isFreshSignup = Number.isFinite(createdMs) && Date.now() - createdMs < 15 * 60_000;
        const trackedKey = `orumi.signup_tracked.${session.user.id}`;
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
      return;
    }
    if (status === "signed-out" && identifiedRef.current !== null) {
      identifiedRef.current = null;
      resetAnalytics();
    }
  }, [status, session]);

  return null;
}

const DocsPage = lazy(() => import("./app/DocsPage"));
const HelpPage = lazy(() => import("./app/HelpPage"));
const SignUpPage = lazy(() => import("./app/auth/SignUpPage"));
const WelcomePage = lazy(() => import("./app/onboarding/WelcomePage"));
const RehearsePage = lazy(() => import("./app/onboarding/RehearsePage"));
const NotionInterstitialPage = lazy(() => import("./app/onboarding/NotionInterstitialPage"));
const MeetStepPage = lazy(() => import("./app/onboarding/MeetStepPage"));
const InstallExtensionPage = lazy(() => import("./app/onboarding/InstallExtensionPage"));
const DataSetupPage = lazy(() => import("./app/onboarding/DataSetupPage"));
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

const DashboardShell = lazy(() =>
  import("./app/dashboard/DashboardShell").then((m) => ({ default: m.DashboardShell })),
);
const SharedDashboard = lazy(() => import("./app/dashboard/SharedDashboard"));
const VaultsPage = lazy(() => import("./app/dashboard/VaultsPage"));
const IntegrationsPage = lazy(() => import("./app/dashboard/IntegrationsPage"));
const SettingsPage = lazy(() => import("./app/dashboard/SettingsPage"));
const AccountPage = lazy(() => import("./app/dashboard/AccountPage"));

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
  if (!accountsEnabled) return <Page><DashboardShell>{children}</DashboardShell></Page>;
  return (
    <ProtectedRoute>
      <Suspense fallback={<RouteFallback />}>
        <DashboardShell>{children}</DashboardShell>
      </Suspense>
    </ProtectedRoute>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Appearance />
    <RootAuthProvider>
      <AnalyticsBridge />
      <MotionProvider>
        <Routes>
          <Route path="/" element={<App />} />
          <Route path="/docs" element={<Page><DocsPage /></Page>} />
          <Route path="/help" element={<Page><HelpPage /></Page>} />
          <Route path="/signup/*" element={accountsEnabled ? <EmailAccount mode="signup" /> : <Navigate to="/dashboard" replace />} />
          <Route path="/login/*" element={accountsEnabled ? <EmailAccount mode="login" /> : <Navigate to="/dashboard" replace />} />
          <Route path="/forgot-password" element={accountsEnabled ? <EmailAccount mode="forgot" /> : <Navigate to="/dashboard" replace />} />
          <Route path="/reset-password" element={accountsEnabled ? <EmailAccount mode="reset" /> : <Navigate to="/dashboard" replace />} />
          <Route path="/signup/google" element={accountsEnabled ? (isClerkEnabled() ? <Navigate to="/signup" replace /> : <Page><SignUpPage /></Page>) : <Navigate to="/dashboard" replace />} />
          <Route path="/meet-addon" element={<Page><MeetAddonApp /></Page>} />
          <Route path="/meet-app" element={<Page><MeetAddonApp /></Page>} />
          <Route path="/studio" element={<Page><StudioPage /></Page>} />
          <Route path="/virtualcam" element={<Page><VirtualCamDashboard /></Page>} />
          <Route path="/meet" element={<MeetGatePage />} />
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
              // here rather than be bounced to /signup. The page already copes:
              // getAuthClient() falls back to the demo session when Supabase is
              // unconfigured, listCards failures degrade to an empty library, and
              // a rejected generate surfaces the engine's error on the page.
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
          <Route
            path="/setup/meet"
            element={
              <ProtectedRoute>
                <Page><MeetStepPage /></Page>
              </ProtectedRoute>
            }
          />
          <Route
            path="/setup/extension"
            element={
              <ProtectedRoute>
                <Page><InstallExtensionPage /></Page>
              </ProtectedRoute>
            }
          />
          <Route
            path="/setup/install"
            element={
              <ProtectedRoute>
                <Page><InstallExtensionPage /></Page>
              </ProtectedRoute>
            }
          />
          <Route
            path="/setup/data"
            element={
              <ProtectedRoute>
                <Page><DataSetupPage /></Page>
              </ProtectedRoute>
            }
          />
          <Route
            path="/setup/data-setup"
            element={
              <ProtectedRoute>
                <Page><DataSetupPage /></Page>
              </ProtectedRoute>
            }
          />

          <Route path="/dashboard" element={<DashboardLayout>{accountsEnabled || isGuestVaultEnabled() ? <VaultsPage /> : <SharedDashboard />}</DashboardLayout>} />
          <Route path="/dashboard/cards/*" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard/review" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard/integrations" element={accountsEnabled ? <DashboardLayout><IntegrationsPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
          <Route path="/dashboard/settings" element={accountsEnabled ? <DashboardLayout><SettingsPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
          <Route path="/dashboard/activity" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard/account" element={accountsEnabled ? <DashboardLayout><AccountPage /></DashboardLayout> : <Navigate to="/dashboard" replace />} />
        </Routes>
      </MotionProvider>
    </RootAuthProvider>
  </BrowserRouter>,
);
