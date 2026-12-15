import { Elephant } from "../components/Elephant";
import { ThemeToggle } from "../components/Appearance";
import { MeetFrame } from "../meet/components/MeetFrame";
import { RoomBrand } from "../meet/components/RoomBrand";
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ClerkFailed, ClerkLoaded, ClerkLoading, SignIn, SignUp } from '@clerk/react';
import { getEmailAuth, isDemoSession } from '@/lib/auth';
import { isClerkEnabled } from '@/lib/env';
import { useAuth } from './AuthContext';
import '../dashboard/vaults.css';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
const labels: Record<Mode, string> = {
  login: 'Log in', signup: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password',
};

function useIsDarkTheme(): boolean {
  const [dark, setDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );
  useEffect(() => {
    const sync = () => setDark(document.documentElement.classList.contains('dark'));
    sync();
    window.addEventListener('appearance', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('appearance', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return dark;
}

function buildClerkAppearance(dark: boolean) {
  return {
    variables: {
      colorPrimary: dark ? '#b39afa' : '#6340bc',
      colorPrimaryForeground: dark ? '#101114' : '#ffffff',
      colorText: dark ? '#f5f5f7' : '#17181b',
      colorTextSecondary: dark ? '#a8abb4' : '#62656d',
      colorBackground: dark ? '#1b1c20' : '#ffffff',
      colorInputBackground: dark ? '#101114' : '#f5f6f8',
      colorInputText: dark ? '#f5f5f7' : '#17181b',
      colorNeutral: dark ? '#f5f5f7' : '#17181b',
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter Variable", system-ui, sans-serif',
      borderRadius: '12px',
    },
    elements: {
      rootBox: 'orumi-cl-root',
      cardBox: 'orumi-cl-cardbox',
      card: 'orumi-cl-card',
      headerTitle: 'orumi-cl-title',
      headerSubtitle: 'orumi-cl-subtitle',
      socialButtonsBlockButton: 'orumi-cl-social',
      formButtonPrimary: 'orumi-cl-primary',
      formFieldInput: 'orumi-cl-input',
      footer: 'orumi-cl-footer',
      footerActionLink: 'orumi-cl-link',
    },
  };
}

export default function EmailAccount({ mode }: { mode: Mode }) {
  return <AccountForm key={mode} mode={mode} />;
}

function safeTarget(from: unknown, search = ''): string {
  const candidate = typeof from === 'string' && from ? from : new URLSearchParams(search).get('redirect_url');
  if (typeof candidate === 'string' && /^\/(?!\/)[\w/-]*(?:\?[\w=&%-]*)?$/.test(candidate)) {
    return candidate;
  }
  return '/dashboard';
}

function AccountForm({ mode }: { mode: Mode }) {
  const { session, signInWithGoogle, status } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const dark = useIsDarkTheme();
  const appearance = useMemo(() => buildClerkAppearance(dark), [dark]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const target = safeTarget((location.state as { from?: unknown } | null)?.from, location.search);

  if ((mode === 'login' || mode === 'signup') && status === 'signed-in' && session && !isDemoSession(session)) {
    return <Navigate to={target} replace />;
  }

  if (isClerkEnabled() && (mode === 'forgot' || mode === 'reset')) {
    return <Navigate to="/login" replace />;
  }

  const clerkActive = isClerkEnabled();
  const auth = getEmailAuth();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!auth || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'login') {
        const result = await auth.signInWithPassword({ email: email.trim(), password });
        if (result.error) throw result.error;
        navigate(target, { replace: true });
      } else if (mode === 'signup') {
        const result = await auth.signUp({ email: email.trim(), password,
          options: { emailRedirectTo: window.location.origin + '/login' } });
        if (result.error) throw result.error;
        if (result.data.session) navigate('/dashboard', { replace: true });
        else setNotice('Check your inbox for the link to verify your email.');
      } else if (mode === 'forgot') {
        const result = await auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/reset-password' });
        if (result.error) throw result.error;
        setNotice('If an account exists for this email, a reset link is on its way.');
      } else {
        const result = await auth.updateUser({ password });
        if (result.error) throw result.error;
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete that request.');
    } finally { setBusy(false); }
  }

  return (
    <MeetFrame className="meeting-entry orumi-auth-page">
      <header className="flow-header">
        <RoomBrand /><ThemeToggle />
        <Link to="/">
          <ArrowLeft /> Back to the site
        </Link>
      </header>
      <main className="entry-layout orumi-auth-layout">
        <section className="entry-intro orumi-auth-intro">
          <span className="flow-eyebrow"><span />{mode === 'signup' ? 'Host account' : 'Orumi account'}</span>
          <h1>
            {mode === 'signup'
              ? <>Bring your <em>vaults.</em></>
              : <>Welcome back to <em>Orumi.</em></>}
          </h1>
          <p>
            {mode === 'signup'
              ? 'Create an account to host meetings and connect your private vaults.'
              : 'Sign in to host meetings and surface answers from your private vaults.'}
          </p>
          <div className="orumi-auth-stage">
            <Elephant interactive mood={mode === 'signup' ? 'live' : 'idle'} />
          </div>
        </section>

        <section className="entry-door orumi-auth-door" aria-label={labels[mode]}>
          {clerkActive ? (
            <div className="orumi-clerk-host">
              <ClerkLoading>
                <div className="orumi-auth-loading" role="status" aria-label="Loading sign-in">
                  <span className="route-loading-label">
                    <span className="relative flex size-1.5">
                      <span
                        className="absolute inset-0 rounded-full bg-[#73549d]"
                        style={{ animation: 'pulse-ring 1.8s cubic-bezier(0.16,1,0.3,1) infinite' }}
                      />
                      <span className="relative size-1.5 rounded-full bg-[#73549d]" />
                    </span>
                    Loading {mode === 'signup' ? 'sign-up' : 'sign-in'}…
                  </span>
                </div>
              </ClerkLoading>
              <ClerkFailed>
                <div className="orumi-auth-failed">
                  <p className="flow-error" role="alert">
                    Clerk could not load on this host. Production keys (<code>pk_live_</code>) require a custom domain with DNS configured; use a Clerk development key (<code>pk_test_</code>) for <code>*.vercel.app</code> deployments or connect your custom domain.
                  </p>
                  <Link className="flow-secondary" to="/meet">
                    Join or preview a room <ArrowRight />
                  </Link>
                </div>
              </ClerkFailed>
              <ClerkLoaded>
                {mode === 'signup' ? (
                  <SignUp
                    routing="path"
                    path="/signup"
                    signInUrl="/login"
                    fallbackRedirectUrl={target}
                    appearance={appearance}
                  />
                ) : (
                  <SignIn
                    routing="path"
                    path="/login"
                    signUpUrl="/signup"
                    fallbackRedirectUrl={target}
                    appearance={appearance}
                  />
                )}
              </ClerkLoaded>
            </div>
          ) : (
            <div className="orumi-legacy-auth">
              <h2>{labels[mode]}</h2>
              <p>
                {mode === 'signup'
                  ? 'Set up your host account to keep private vaults across sessions.'
                  : 'Sign in with email or Google to continue.'}
              </p>
              {auth ? (
                <form onSubmit={submit}>
                  {mode !== 'reset' && (
                    <label>
                      Email
                      <input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
                    </label>
                  )}
                  {mode !== 'forgot' && (
                    <label>
                      {mode === 'reset' ? 'New password' : 'Password'}
                      <input
                        required
                        type="password"
                        minLength={mode === 'login' ? undefined : 8}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                      />
                    </label>
                  )}
                  <button className="flow-primary" disabled={busy || (mode === 'reset' && !session)}>
                    {busy ? 'Please wait…' : mode === 'forgot' ? 'Send reset link' : labels[mode]} <ArrowRight size={16} />
                  </button>
                  {mode === 'reset' && status === 'signed-out' && (
                    <p>This recovery link is missing or expired. <Link to="/forgot-password">Request a new link</Link>.</p>
                  )}
                </form>
              ) : (
                <p>Email accounts are unavailable on this deployment.</p>
              )}
              {notice && <p role="status">{notice}</p>}
              {error && <p className="flow-error" role="alert">{error}</p>}
              <nav className="orumi-auth-links" aria-label="Account options">
                {mode === 'login' ? (
                  <>
                    <Link to="/signup">Create an account</Link>
                    <Link to="/forgot-password">Forgot password?</Link>
                    {auth && (
                      <button type="button" className="flow-secondary" onClick={() => void signInWithGoogle().catch(err => setError(err.message))}>
                        Continue with Google
                      </button>
                    )}
                  </>
                ) : (
                  <Link to="/login">Back to log in</Link>
                )}
              </nav>
            </div>
          )}
        </section>
      </main>
      <footer className="flow-bottom">
        <span>Orumi</span>
        <Link to="/help">Account help ↗</Link>
      </footer>
    </MeetFrame>
  );
}
