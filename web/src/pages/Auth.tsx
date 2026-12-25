import { Link, Navigate, useLocation } from 'react-router';
import { api, type User } from '../api';
import { HillView } from '../three';
import { Field, Logo, ThemeButton, PasswordField, Problem, useAction, useSession, useTitle } from '../ui';

export default function Auth({ mode }: { mode: 'login' | 'signup' }) {
  const joining = mode === 'signup', { user, setUser } = useSession(), { busy, error, submit } = useAction();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/app';
  useTitle(joining ? 'Create an account' : 'Log in');
  if (user) return <Navigate to={from} replace />;
  return (
    <main className="auth">
      <div className="auth-map" aria-hidden="true"><HillView drift aside={-0.21} room={0.54} distance={17} lift={0.6} /></div>
      <div className="auth-side">
        <div className="auth-top"><Logo /><ThemeButton /></div>
        <form onSubmit={submit(async form => setUser((await api<{ user: User }>('POST', 'auth/' + mode, Object.fromEntries(form))).user))}>
          <h1>{joining ? 'Create an account' : 'Welcome back'}</h1>
          <p>{joining ? 'Save your tries and compare them later.' : 'Log in to see your experiments.'}</p>
          {joining && <Field label="Your name" name="name" autoComplete="name" required maxLength={60} />}
          <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} />
          <PasswordField label="Password" name="password" autoComplete={joining ? 'new-password' : 'current-password'} minLength={joining ? 8 : undefined}
            hint={joining ? 'At least 8 characters. Keep it safe: there is no "forgot password" yet.' : undefined} />
          <Problem>{error}</Problem>
          <button className="button large" disabled={busy}>{busy ? 'One moment...' : joining ? 'Create account' : 'Log in'}</button>
          <p>{joining ? <>Already have an account? <Link to="/login">Log in</Link></> : <>New here? <Link to="/signup">Create an account</Link></>}</p>
        </form>
      </div>
    </main>
  );
}
