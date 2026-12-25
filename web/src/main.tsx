import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import Landing from './pages/Landing';
import './magnet';
import './theme';
import { SessionProvider, useSession } from './ui';
import './styles.css';

const Auth = lazy(() => import('./pages/Auth'));
const Shell = lazy(() => import('./pages/Shell'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const ExperimentPage = lazy(() => import('./pages/ExperimentPage'));
const Keys = lazy(() => import('./pages/Keys'));
const Account = lazy(() => import('./pages/Account'));
const Docs = lazy(() => import('./pages/Docs'));

function Members() {
  const { user } = useSession(), { pathname } = useLocation();
  if (user === undefined) return <p className="waiting" role="status">Loading...</p>;
  return user ? <Shell><Outlet /></Shell> : <Navigate to="/login" replace state={{ from: pathname }} />;
}
function Scroll() {
  const { pathname, hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); else scrollTo(0, 0); }, [pathname, hash]);
  return null;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><SessionProvider><Scroll />
    <Suspense fallback={<p className="waiting" role="status">Loading...</p>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Auth key="login" mode="login" />} />
        <Route path="/signup" element={<Auth key="signup" mode="signup" />} />
        <Route path="/docs" element={<Docs />} />
        <Route path="/app" element={<Members />}>
          <Route index element={<Dashboard />} />
          <Route path="experiments/:id" element={<ExperimentPage />} />
          <Route path="keys" element={<Keys />} />
          <Route path="account" element={<Account />} />
        </Route>
        <Route path="*" element={<main className="waiting"><h1>Nothing here</h1><p><a href="/">Go to the home page</a></p></main>} />
      </Routes>
    </Suspense>
  </SessionProvider></BrowserRouter></StrictMode>,
);
