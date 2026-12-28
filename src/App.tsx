import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/core/auth/AuthProvider';
import { hasStoredSession } from '@/core/auth/supabase';
import { misconfigured } from '@/config/runtime';
import { SECTIONS } from '@/core/sections';
import { BootScreen } from '@/components/ui/BrandMark';
import { PageBoundary } from '@/components/ui/ErrorBoundary';
import { firstRenderDone } from '@/components/ui/splash';
import { SignIn } from '@/features/auth/SignIn';
import { SignUp } from '@/features/auth/SignUp';
import { VerifyEmail } from '@/features/auth/VerifyEmail';
import { ForgotPassword, ForgotUsername, ResetPassword } from '@/features/auth/Recovery';
import { AuthCallback } from '@/features/auth/Callback';
import { AuthConfirm } from '@/features/auth/Confirm';
import { CookieBanner } from '@/components/legal/CookieBanner';
import { Landing } from '@/features/landing/Landing';
import { NotFound } from '@/features/landing/NotFound';
import { PublicRoutes } from './PublicRoutes';

/**
 * Route table. Public pages (PublicRoutes) are part of the main bundle; the signed-in application (every section, the map,
 * billing and account) lives in ProtectedApp and loads on demand, so the landing page stays fast.
 * To ship a section, add its feature module to ProtectedApp.
 */
const ProtectedApp = lazy(() => import('./ProtectedApp'));

/** First path segments that belong to the signed-in application. */
// projects, fiber, operations and resources were removed (2026-12-21); their old links redirect to the map.
const APP_ROOTS = new Set(['account', 'billing', 'research', 'projects', 'fiber', 'operations', 'resources', ...SECTIONS.map((s) => s.path.split('/')[1]).filter(Boolean)]);

function AppLoader() {
  return <PageBoundary><Suspense fallback={<BootScreen />}><ProtectedApp /></Suspense></PageBoundary>;
}

/**
 * One route for "/" and every other unmatched path, so moving between app pages never remounts
 * the signed-in app. "/" shows the landing page to visitors and the map to signed-in users (and to the local
 * test workspace). Other paths are application pages (which ask for sign-in if needed) or the 404 page.
 */
function Gate() {
  const { status } = useAuth();
  const { pathname } = useLocation();
  if (pathname === '/') {
    if (misconfigured || status === 'signed_out') return <Landing />;
    // While the saved session is checked: a browser with no saved session is a visitor, so show the page at once.
    if (status === 'loading' && !hasStoredSession()) return <Landing />;
    return <AppLoader />;
  }
  return APP_ROOTS.has(pathname.split('/')[1] ?? '') ? <AppLoader /> : <NotFound />;
}

export default function App() {
  // Runs after the first render's own loading screens have taken hold, so the two meet without a gap.
  useEffect(firstRenderDone, []);
  return (
    <BrowserRouter>
      <AuthProvider>
        <PublicRoutes>
          <Route path="welcome" element={<Navigate to="/home" replace />} />
          <Route path="security" element={<Navigate to="/home" replace />} />
          <Route path="signin" element={<SignIn />} />
          <Route path="signup" element={<SignUp />} />
          <Route path="verify-email" element={<VerifyEmail />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="forgot-username" element={<ForgotUsername />} />
          <Route path="reset-password" element={<ResetPassword />} />
          <Route path="auth/callback" element={<AuthCallback />} />
          <Route path="auth/confirm" element={<AuthConfirm />} />
          <Route path="*" element={<Gate />} />
        </PublicRoutes>
        <CookieBanner />
      </AuthProvider>
    </BrowserRouter>
  );
}
