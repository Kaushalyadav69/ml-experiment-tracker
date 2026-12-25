import { createContext, use, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { api, type User } from './api';
import { setTheme, useTheme } from './theme';

// ---------- who is logged in ----------
interface Session { user: User | null | undefined; setUser: (user: User | null) => void }
const SessionContext = createContext<Session>({ user: undefined, setUser: () => {} });
export const useSession = () => use(SessionContext);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(); // undefined means "still asking the server"
  useEffect(() => { api<{ user: User | null }>('GET', 'auth/me').then(r => setUser(r.user), () => setUser(null)); }, []);
  return <SessionContext value={{ user, setUser }}>{children}</SessionContext>;
}

// ---------- small pieces ----------
export function useTitle(title: string) {
  useEffect(() => { document.title = title === 'ML Experiment Tracker' ? title : `${title} | ML Experiment Tracker`; }, [title]);
}

export const Logo = () => (
  <Link to="/" className="logo">
    <svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.500" aria-hidden="true"><path d="M2 17C2 8 9 3 17 4s13 7 12 14-8 10-15 9S2 25 2 17Z" /><path d="M7 17c0-5 5-8 10-7.500s8 4 7.500 8-5 6-9.500 5.500S7 21.500 7 17Z" /><path d="M11.500 17c0-2 2-3.500 4.500-3.300s4 1.800 3.800 3.500-2.500 2.700-4.600 2.500-3.700-1-3.700-2.700Z" fill="currentColor" stroke="none" /></svg>
    <span>ML Experiment Tracker</span>
  </Link>
);

export function ThemeButton() {
  const day = useTheme() === 'day', next = day ? 'Night mode' : 'Day mode';
  return (
    <button type="button" className="theme" aria-label={next} title={next} onClick={() => setTheme(day ? 'night' : 'day')}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">{day
        ? <path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z" strokeLinejoin="round" />
        : <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.280 5.280l2.120 2.120M16.600 16.600l2.120 2.120M5.280 18.720l2.120-2.120M16.600 7.400l2.120-2.120" /></>}</svg>
    </button>
  );
}

export function TopBar() {
  const { user } = useSession();
  return (
    <header className="top">
      <Logo />
      <nav>
        <a href="/#graph">Read the graph</a>
        <NavLink to="/docs">API</NavLink>
        <ThemeButton />
        {user ? <Link className="button" to="/app">Open dashboard</Link> : user === null && <><NavLink to="/login">Log in</NavLink><Link className="button" to="/signup">Sign up</Link></>}
      </nav>
    </header>
  );
}

/** Runs a request once at a time, and keeps its error message for the page to show. */
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Try again.'); }
    setBusy(false);
  };
  const submit = (work: (form: FormData, element: HTMLFormElement) => Promise<unknown>) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const element = e.currentTarget;
    run(() => work(new FormData(element), element));
  };
  return { busy, error, run, submit };
}

export const Problem = ({ children }: { children: ReactNode }) => children ? <p className="problem" role="alert">{children}</p> : null;

export function Field({ label, hint, ...input }: { label: string; hint?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className="field"><span>{label}</span><input {...input} />{hint && <small>{hint}</small>}</label>;
}

export function PasswordField({ label, hint, ...input }: { label: string; hint?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={input.name}>{label}</label>
      <span className="with-button"><input {...input} id={input.name} type={shown ? 'text' : 'password'} required maxLength={128} />
        <button type="button" className="quiet" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button></span>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function CopyButton({ text, children = 'Copy' }: { text: string; children?: ReactNode }) {
  const [copied, setCopied] = useState(false), timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <button type="button" className="button second" onClick={async () => {
    try { await navigator.clipboard.writeText(text); } catch { return; }
    setCopied(true); clearTimeout(timer.current); timer.current = window.setTimeout(() => setCopied(false), 1800);
  }}>{copied ? 'Copied' : children}</button>;
}

/** Shows Gemini's simple Markdown. Everything is plain text to React, so nothing in it can run. */
export function Markdown({ text }: { text: string }) {
  const bold = (line: string) => line.split(/\*\*(.+?)\*\*/g).map((part, i) => i % 2 ? <b key={i}>{part}</b> : part);
  const blocks: ReactNode[] = [];
  let list: ReactNode[] = [];
  const endList = () => { if (list.length) { blocks.push(<ul key={blocks.length}>{list}</ul>); list = []; } };
  for (const line of text.split('\n').map(l => l.trim())) {
    const item = line.match(/^(?:[-*]|\d+\.)\s+(.*)/), heading = line.match(/^#+\s+(.*)/);
    if (item) { list.push(<li key={list.length}>{bold(item[1])}</li>); continue; }
    endList();
    if (heading) blocks.push(<h3 key={blocks.length}>{bold(heading[1])}</h3>);
    else if (line) blocks.push(<p key={blocks.length}>{bold(line)}</p>);
  }
  endList();
  return <div className="prose">{blocks}</div>;
}

/** The visitor's own Gemini key. This tab remembers it; closing the tab forgets it. */
export function useGeminiKey() {
  const [key, setKey] = useState(() => { try { return sessionStorage.getItem('gemini-key') ?? ''; } catch { return ''; } });
  return [key, (value: string) => { setKey(value); try { sessionStorage.setItem('gemini-key', value.trim()); } catch { /* storage may be blocked */ } }] as const;
}
