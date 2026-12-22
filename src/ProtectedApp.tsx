import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { BootScreen } from '@/components/ui/BrandMark';
import { PageBoundary } from '@/components/ui/ErrorBoundary';
import { hasStoredSession } from '@/core/auth/supabase';
import { SECTIONS } from '@/core/sections';
import { AppShell } from '@/layout/AppShell';
import { AiLayout } from '@/features/ai/AiLayout';
import { AiSetup } from '@/features/ai/Setup';
import { RequireAuth } from '@/features/auth/Protected';
import { AccountSettings } from '@/features/auth/AccountSettings';
import { Billing } from '@/features/billing/Billing';
import { SectionPlaceholder } from '@/features/sections/SectionPlaceholder';

const NewProject = lazy(() => import('@/features/projects/NewProjectPage').then((m) => ({ default: m.NewProjectPage })));
const DataOps = lazy(() => import('@/features/dataops/DataOps'));
const ResearchPage = lazy(() => import('@/features/research/ResearchPage').then((m) => ({ default: m.ResearchPage })));
const mapCode = () => import('@/features/mapping/MappingPage');
const MappingPage = lazy(() => mapCode().then((m) => ({ default: m.MappingPage })));
// Somebody who comes back opens the map. Its code is the largest file of the app, so it is fetched while their account loads, not after.
if (hasStoredSession() && /^\/(mapping\/?)?$/.test(window.location.pathname)) mapCode().catch(() => {}); // a failure is reported when the page opens

/** A page with its own code: the branded loading screen while it arrives, a way on if it does not. */
const Page = ({ children }: { children: ReactNode }) => <PageBoundary resetKey={useLocation().pathname}><Suspense fallback={<BootScreen />}>{children}</Suspense></PageBoundary>;

/** The signed-in application. Loaded on demand, so the public landing page stays small and fast. */
export default function ProtectedApp() {
  return (
    <Routes>
          <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="account" element={<AccountSettings />} />
            <Route path="billing" element={<Billing />} />
            <Route path="research" element={<Navigate to="/ai" replace />} />
            <Route path="data-ops" element={<Page><DataOps /></Page>} />
            <Route index element={<Navigate to="/mapping" replace />} />
            <Route path="mapping" element={<Page><MappingPage /></Page>} />
            <Route path="projects/new" element={<Page><NewProject /></Page>} />
            {/* Removed modules: old links land on the map. */}
            <Route path="projects/*" element={<Navigate to="/mapping" replace />} />
            <Route path="fiber/*" element={<Navigate to="/mapping" replace />} />
            <Route path="operations/*" element={<Navigate to="/mapping" replace />} />
            <Route path="resources/*" element={<Navigate to="/mapping" replace />} />
            <Route path="ai" element={<AiLayout />}>
              <Route index element={<Page><ResearchPage /></Page>} />
              <Route path="setup" element={<AiSetup />} />
              <Route path="*" element={<Navigate to="/ai" replace />} />
            </Route>
            {SECTIONS.filter((s) => s.status === 'planned').map((s) => (
              <Route key={s.id} path={s.path} element={<SectionPlaceholder />} />
            ))}
            <Route path="*" element={<SectionPlaceholder />} />
          </Route>
          </Route>
    </Routes>
  );
}
