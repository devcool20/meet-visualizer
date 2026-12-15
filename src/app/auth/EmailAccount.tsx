import { Archive } from "@/app/components/InkIcons";
import { Elephant } from "../components/Elephant";
import { useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { SignIn, SignUp } from '@clerk/react';
import { getEmailAuth, isDemoSession } from '@/lib/auth';
import { isClerkEnabled } from '@/lib/env';
import { useAuth } from './AuthContext';
import '../dashboard/vaults.css';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
const labels: Record<Mode, string> = {
  login: 'Log in', signup: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password',
};

const clerkAppearance = {
  variables: {
    colorPrimary: '#64459b',
    colorText: '#101114',
    colorTextSecondary: '#61596b',
    colorBackground: '#fffdf8',
    colorInputBackground: '#ffffff',
    colorInputText: '#101114',
    fontFamily: '"Manrope", system-ui, sans-serif',
    borderRadius: '12px',
  },
  elements: {
    rootBox: 'w-full',
    cardBox: 'w-full shadow-none border border-[#d5cddd] rounded-2xl',
    card: 'bg-[#fffdf8] shadow-none p-6',
    formButtonPrimary: 'bg-[#64459b] hover:bg-[#503182] text-white font-semibold rounded-full',
  },
};

export default function EmailAccount({ mode }: { mode: Mode }) {
  return <AccountForm key={mode} mode={mode} />;
}

function safeTarget(from: unknown): string {
  if (typeof from === 'string' && /^\/(?!\/)[\w/-]*(?:\?[\w=&%-]*)?$/.test(from)) {
    return from;
  }
  return '/dashboard';
}

function AccountForm({ mode }: { mode: Mode }) {
  const { session, signInWithGoogle, status } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const target = safeTarget((location.state as { from?: unknown } | null)?.from);

  if ((mode === 'login' || mode === 'signup') && status === 'signed-in' && session && !isDemoSession(session)) {
    return <Navigate to={target} replace />;
  }

  if (isClerkEnabled()) {
    if (mode === 'forgot' || mode === 'reset') {
      return <Navigate to="/login" replace />;
    }
    return (
      <main className="vault-auth">
        <section className="vault-auth-form vault-auth-clerk">
          <Link className="vault-brand" to="/"><Archive size={25} /> Orumi</Link>
          <p className="vault-auth-subtitle">
            {mode === 'signup'
              ? 'Create an account to host meetings and connect your private vaults.'
              : 'Sign in to host meetings and access your private vaults.'}
          </p>
          <div className="vault-clerk-widget">
            {mode === 'signup' ? (
              <SignUp
                routing="path"
                path="/signup"
                signInUrl="/login"
                fallbackRedirectUrl={target}
                appearance={clerkAppearance}
              />
            ) : (
              <SignIn
                routing="path"
                path="/login"
                signUpUrl="/signup"
                fallbackRedirectUrl={target}
                appearance={clerkAppearance}
              />
            )}
          </div>
        </section>
        <div className="vault-auth-art" aria-hidden="true"><Elephant/></div>
      </main>
    );
  }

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

  return <main className="vault-auth">
    <section className="vault-auth-form">
      <Link className="vault-brand" to="/"><Archive size={25} /> Orumi</Link>
      <h1>{labels[mode]}</h1>
      {auth ? <form onSubmit={submit}>
        {mode !== 'reset' && <label>Email<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
        {mode !== 'forgot' && <label>{mode === 'reset' ? 'New password' : 'Password'}
          <input required type="password" minLength={mode === 'login' ? undefined : 8}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} />
        </label>}
        <button className="vault-primary" disabled={busy || (mode === 'reset' && !session)}>
          {busy ? 'Please wait…' : mode === 'forgot' ? 'Send reset link' : labels[mode]} <ArrowRight size={16} />
        </button>
        {mode === 'reset' && status === 'signed-out' && <p>This recovery link is missing or expired. <Link to="/forgot-password">Request a new link</Link>.</p>}
      </form> : <p>Email accounts are unavailable on this deployment.</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <nav aria-label="Account options">
        {mode === 'login' ? <><Link to="/signup">Create an account</Link><Link to="/forgot-password">Forgot password?</Link>
          {auth && <button type="button" onClick={() => void signInWithGoogle().catch(err => setError(err.message))}>Continue with Google</button>}</>
          : <Link to="/login">Back to log in</Link>}
      </nav>
    </section>
    <div className="vault-auth-art" aria-hidden="true"><Elephant/></div>
  </main>;
}
