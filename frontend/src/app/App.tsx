import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthProvider';
import { AuthPage } from '../features/auth/AuthPage';
import { ProtectedRoute } from '../features/auth/ProtectedRoute';
import { Home } from './Home';
import { EmailVerificationPage } from '../features/auth/EmailVerificationPage';
import { PasswordResetPage } from '../features/auth/PasswordResetPage';
import { AdminRoute } from '../features/admin/AdminRoute';
import { AdminPage } from '../features/admin/AdminPage';
import { MushroomIdentificationPage } from '../features/maps/MushroomIdentification';
import { SharedMaps } from '../features/sharing/SharedMaps';
import { lazy, Suspense } from 'react';
const AnalyticsPage=lazy(()=>import('../features/analytics/AnalyticsPage').then(module=>({default:module.AnalyticsPage})));

export function App() {
  return <AuthProvider><Routes>
    <Route path="/" element={<Navigate to="/app" replace />} />
    <Route path="/login" element={<AuthPage key="login" mode="login" />} />
    <Route path="/register" element={<AuthPage key="register" mode="register" />} />
    <Route path="/verify-email" element={<EmailVerificationPage />} />
    <Route path="/forgot-password" element={<PasswordResetPage key="request" mode="request" />} />
    <Route path="/reset-password" element={<PasswordResetPage key="reset" mode="reset" />} />
    <Route element={<ProtectedRoute />}>
      <Route path="/app" element={<Home />} />
      <Route path="/app/maps" element={<Home />} />
      <Route path="/app/maps/:id" element={<Home />} />
      <Route path="/app/maps/:id/analytics" element={<Suspense fallback={<main className="session-screen" role="status">Wczytywanie analizy…</main>}><AnalyticsPage /></Suspense>} />
      <Route path="/app/identify" element={<MushroomIdentificationPage />} />
      <Route path="/app/shared" element={<SharedMaps />} />
      <Route element={<AdminRoute />}><Route path="/app/admin" element={<AdminPage />} /></Route>
    </Route>
    <Route path="*" element={<main className="not-found"><p className="eyebrow">404 / POZA SZLAKIEM</p><h1>Tego miejsca nie ma na mapie.</h1><Link to="/app">Wróć na początek →</Link></main>} />
  </Routes></AuthProvider>;
}
