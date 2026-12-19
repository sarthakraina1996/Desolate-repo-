import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api } from './lib/api.js';
import { AuthContext } from './lib/auth.js';
import { setCompanyFormat } from './lib/format.js';
import { Loading, ToastProvider } from './components/ui.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';

const Financials = lazy(() => import('./pages/Financials.jsx'));
const Forecast = lazy(() => import('./pages/Forecast.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const Strategy = lazy(() => import('./pages/Strategy.jsx'));
const Growth = lazy(() => import('./pages/Growth.jsx'));
const Market = lazy(() => import('./pages/Market.jsx'));
const Risks = lazy(() => import('./pages/Risks.jsx'));
const Desk = lazy(() => import('./pages/Desk.jsx'));
const AssistantPage = lazy(() => import('./pages/AssistantPage.jsx'));
const Knowledge = lazy(() => import('./pages/Knowledge.jsx'));
const Documents = lazy(() => import('./pages/Documents.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));

export default function App() {
  const [auth, setAuth] = useState({ loading: true, user: null, company: null, ai: false });

  const refresh = useCallback(async () => {
    try {
      const me = await api.get('/auth/me');
      setCompanyFormat(me.company);
      setAuth({ loading: false, ...me });
    } catch {
      setAuth({ loading: false, user: null, company: null, ai: false });
    }
  }, []);

  useEffect(() => {
    refresh();
    const out = () => setAuth((a) => ({ ...a, user: null }));
    window.addEventListener('meridian:signed-out', out);
    return () => window.removeEventListener('meridian:signed-out', out);
  }, [refresh]);

  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    setAuth({ loading: false, user: null, company: null, ai: false });
  };

  if (auth.loading) return <Loading label="Opening Meridian…" />;

  return (
    <ToastProvider>
      <AuthContext.Provider value={{ ...auth, refresh, logout }}>
        {!auth.user ? (
          <Login onSignedIn={refresh} />
        ) : (
          <Layout>
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/financials" element={<Financials />} />
                <Route path="/forecast" element={<Forecast />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/strategy" element={<Strategy />} />
                <Route path="/growth" element={<Growth />} />
                <Route path="/market" element={<Market />} />
                <Route path="/risks" element={<Risks />} />
                <Route path="/desk" element={<Desk />} />
                <Route path="/assistant" element={<AssistantPage />} />
                <Route path="/knowledge" element={<Knowledge />} />
                <Route path="/documents" element={<Documents />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </Layout>
        )}
      </AuthContext.Provider>
    </ToastProvider>
  );
}
