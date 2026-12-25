import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { api } from '../api';
import { Logo, ThemeButton, useAction, useSession } from '../ui';

export default function Shell({ children }: { children: ReactNode }) {
  const { user, setUser } = useSession(), { busy, run } = useAction();
  return (
    <div className="shell">
      <header>
        <Logo />
        <nav>
          <NavLink to="/app" end>Experiments</NavLink><NavLink to="/app/keys">API keys</NavLink><NavLink to="/docs">API guide</NavLink><NavLink to="/app/account">Account</NavLink>
        </nav>
        <div className="me"><ThemeButton /><span>{user?.name}</span><button type="button" className="quiet" disabled={busy} onClick={() => run(async () => { await api('POST', 'auth/logout'); setUser(null); })}>Log out</button></div>
      </header>
      <main>{children}</main>
    </div>
  );
}
