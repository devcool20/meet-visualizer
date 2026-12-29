import { Elephant } from "../components/Elephant";
import { ThemeToggle } from "../components/Appearance";
import { MeetFrame } from "../meet/components/MeetFrame";
import { RoomBrand } from "../meet/components/RoomBrand";
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ClerkFailed, ClerkLoaded, SignIn, SignUp } from '@clerk/react';
import { getEmailAuth, isDemoSession } from '@/lib/auth';
import { isClerkEnabled } from '@/lib/env';
import { useAuth } from './AuthContext';
import './account-pages.css';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
const labels: Record<Mode, string> = {
  login: 'Log in', signup: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password',
};
const intro: Record<Mode, { heading: string; accent: string; description: string }> = {
  login: {
    heading: 'Welcome back to',
    accent: 'Orumi.',
    description: 'Sign in to host meetings and surface answers from your private vaults.',
  },
  signup: {
    heading: 'Start with',
    accent: 'Orumi.',
    description: 'Create an account to host meetings and connect your private vaults.',
  },
  forgot: {
    heading: 'Reset your',
    accent: 'password.',
    description: 'Enter the email address on your account to request a reset link.',
  },
  reset: {
    heading: 'Choose a new',
    accent: 'password.',
    description: 'Use your new password the next time you sign in to Orumi.',
  },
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
    options: {
      elevation: 'flush' as const,
      unsafe_disableDevelopmentModeWarnings: true,
    },
    variables: {
      colorPrimary: dark ? '#f4f3f8' : '#16151c',
      colorPrimaryForeground: dark ? '#0f1014' : '#ffffff',
      colorForeground: dark ? '#f4f3f8' : '#16151c',
      colorMutedForeground: dark ? '#a9a6b7' : '#5b5868',
      colorMuted: dark ? '#23242e' : '#edeef2',
      colorBackground: dark ? '#181920' : '#ffffff',
      colorInput: dark ? '#0f1014' : '#f6f7f9',
      colorInputForeground: dark ? '#f4f3f8' : '#16151c',
      colorNeutral: dark ? '#ffffff' : '#16151c',
      colorBorder: 'transparent',
      colorRing: 'transparent',
      fontFamily: '"Manrope Variable", "Manrope", system-ui, sans-serif',
      fontSize: '0.875rem',
      borderRadius: '12px',
    },
    elements: {
      rootBox: 'orumi-cl-root',
      cardBox: 'orumi-cl-cardbox',
      card: 'orumi-cl-card',
      main: 'orumi-cl-main',
      form: 'orumi-cl-form',
      formFieldRow: 'orumi-cl-field-row',
      formField: 'orumi-cl-field',
      formFieldInputGroup: 'orumi-cl-input-group',
      header: 'orumi-cl-header',
      headerTitle: 'orumi-cl-title',
      headerSubtitle: 'orumi-cl-subtitle',
      socialButtons: 'orumi-cl-social-wrap',
      socialButtonsBlockButton: 'orumi-cl-social',
      formButtonPrimary: 'orumi-cl-primary',
      formFieldInput: 'orumi-cl-input',
      formFieldLabel: 'orumi-cl-label',
      footer: 'orumi-cl-footer',
      footerActionLink: 'orumi-cl-link',
    },
  };
}

export default function EmailAccount({ mode }: { mode: Mode }) {
  return <AccountForm mode={mode} />;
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
      </header>
      <main className="entry-layout">
        <section className="entry-intro">
          <h1>{intro[mode].heading} <em>{intro[mode].accent}</em></h1>
          <p>{intro[mode].description}</p>
          <Elephant interactive mood={mode === 'signup' ? 'live' : 'idle'} />
        </section>

        <section className="entry-door orumi-auth-door" data-auth-mode={mode} aria-label={labels[mode]}>
          {clerkActive ? (
            <div className="orumi-clerk-host">
              <ClerkFailed>
                <div className="orumi-auth-failed">
                  <h2>{mode === 'signup' ? 'Create an account' : 'Sign in'}</h2>
                  <p>
                    Clerk could not load on this host. Switch to Clerk test keys (<code>pk_test_</code> / <code>sk_test_</code>) for <code>*.vercel.app</code> or attach a custom domain for production keys.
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
                    fallback={null}
                    appearance={appearance}
                  />
                ) : (
                  <SignIn
                    routing="path"
                    path="/login"
                    signUpUrl="/signup"
                    fallbackRedirectUrl={target}
                    fallback={null}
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
    </MeetFrame>
  );
}
