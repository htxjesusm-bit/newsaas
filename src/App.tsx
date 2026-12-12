import { lazy, Suspense } from 'react';
import { FinLayout } from '@/features/finance/FinLayout';
import { FinOverview } from '@/features/finance/Overview';
import { Budgets } from '@/features/finance/Budgets';
import { Costs } from '@/features/finance/Costs';
import { ChangeOrders } from '@/features/finance/ChangeOrders';
import { Revenue } from '@/features/finance/Revenue';
import { Library } from '@/features/finance/Library';
import { FinData } from '@/features/finance/DataTab';
import { QualityLayout, Inspections, Deficiencies, Incidents, CloseoutPage } from '@/features/quality/Quality';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SECTIONS } from '@/core/sections';
import { AppShell } from '@/layout/AppShell';
import { Dashboard } from '@/features/dashboard/Dashboard';
import { ProjectsPage } from '@/features/projects/ProjectsPage';
import { NewProjectPage } from '@/features/projects/NewProjectPage';
import { ProjectDetail } from '@/features/projects/ProjectDetail';
import { FiberLayout } from '@/features/fiber/FiberLayout';
import { InventoryTab } from '@/features/fiber/InventoryTab';
import { CableDetail } from '@/features/fiber/CableDetail';
import { ClosuresTab } from '@/features/fiber/ClosuresTab';
import { ClosureDetail } from '@/features/fiber/ClosureDetail';
import { TraceTab } from '@/features/fiber/TraceTab';
import { CapacityTab } from '@/features/fiber/CapacityTab';
import { TestingTab } from '@/features/fiber/TestingTab';
import { DocsTab } from '@/features/fiber/DocsTab';
import { SearchPage } from '@/features/fiber/SearchPage';
import { OpsLayout } from '@/features/operations/OpsLayout';
import { Overview as OpsOverview } from '@/features/operations/Overview';
import { WorkOrders } from '@/features/operations/WorkOrders';
import { WorkOrderDetail } from '@/features/operations/WorkOrderDetail';
import { Reports } from '@/features/operations/Reports';
import { ReportForm } from '@/features/operations/ReportForm';
import { ReportDetail } from '@/features/operations/ReportDetail';
import { Production } from '@/features/operations/Production';
import { Issues } from '@/features/operations/Issues';
import { Progress as OpsProgress } from '@/features/operations/Progress';
import { FieldDocs } from '@/features/operations/FieldDocs';
import { ResLayout } from '@/features/resources/ResLayout';
import { ResOverview } from '@/features/resources/Overview';
import { People } from '@/features/resources/People';
import { Crews } from '@/features/resources/Crews';
import { Schedule } from '@/features/resources/Schedule';
import { EquipmentPage, FleetPage } from '@/features/resources/Equipment';
import { MaterialsPage, RequestsPage } from '@/features/resources/Materials';
import { Allocation } from '@/features/resources/Allocation';
import { AiLayout } from '@/features/ai/AiLayout';
import { SmartChecks } from '@/features/ai/SmartChecks';
import { Automations } from '@/features/ai/Automations';
import { AiNotifications } from '@/features/ai/Notifications';
import { AiActivity } from '@/features/ai/Activity';
import { AiSetup } from '@/features/ai/Setup';
import { FieldApp } from '@/features/operations/FieldApp';
import { Foreman } from '@/features/operations/Foreman';
import { AuthProvider } from '@/core/auth/AuthProvider';
import { SignIn } from '@/features/auth/SignIn';
import { SignUp } from '@/features/auth/SignUp';
import { VerifyEmail } from '@/features/auth/VerifyEmail';
import { ForgotPassword, ForgotUsername, ResetPassword } from '@/features/auth/Recovery';
import { AuthCallback } from '@/features/auth/Callback';
import { AuthConfirm } from '@/features/auth/Confirm';
import { Home, FeaturesPage, SolutionsPage, FaqPage, ContactPage, SecurityPage } from '@/features/site/Pages';
import { LegalPage } from '@/features/site/Legal';
import { RequireAuth } from '@/features/auth/Protected';
import { AccountSettings } from '@/features/auth/AccountSettings';
import { Billing } from '@/features/billing/Billing';
import { Pricing } from '@/features/billing/Pricing';
import { SectionPlaceholder } from '@/features/sections/SectionPlaceholder';

/**
 * Route table. To ship a section, create its feature module and replace the
 * SectionPlaceholder element for that section's path below.
 */
const MappingPage = lazy(() => import('@/features/mapping/MappingPage').then((m) => ({ default: m.MappingPage })));

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="home" element={<Home />} />
          <Route path="welcome" element={<Navigate to="/home" replace />} />
          <Route path="features" element={<FeaturesPage />} />
          <Route path="solutions" element={<SolutionsPage />} />
          <Route path="faq" element={<FaqPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="security" element={<SecurityPage />} />
          <Route path="acceptable-use" element={<LegalPage kind="acceptable-use" />} />
          <Route path="signin" element={<SignIn />} />
          <Route path="signup" element={<SignUp />} />
          <Route path="verify-email" element={<VerifyEmail />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="forgot-username" element={<ForgotUsername />} />
          <Route path="reset-password" element={<ResetPassword />} />
          <Route path="auth/callback" element={<AuthCallback />} />
          <Route path="auth/confirm" element={<AuthConfirm />} />
          <Route path="terms" element={<LegalPage kind="terms" />} />
          <Route path="privacy" element={<LegalPage kind="privacy" />} />
          <Route path="pricing" element={<Pricing />} />
          <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="account" element={<AccountSettings />} />
            <Route path="billing" element={<Billing />} />
            <Route index element={<Dashboard />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="projects/new" element={<NewProjectPage />} />
            <Route path="projects/:id/:tab?" element={<ProjectDetail />} />
            <Route path="mapping" element={<Suspense fallback={<p className="empty" role="status">Loading map…</p>}><MappingPage /></Suspense>} />
            <Route path="fiber" element={<FiberLayout />}>
              <Route index element={<InventoryTab />} />
              <Route path="cables/:id" element={<CableDetail />} />
              <Route path="closures" element={<ClosuresTab />} />
              <Route path="closures/:id" element={<ClosureDetail />} />
              <Route path="trace" element={<TraceTab />} />
              <Route path="capacity" element={<CapacityTab />} />
              <Route path="testing" element={<TestingTab />} />
              <Route path="docs" element={<DocsTab />} />
              <Route path="search" element={<SearchPage />} />
            </Route>
            <Route path="operations" element={<OpsLayout />}>
              <Route index element={<OpsOverview />} />
              <Route path="work-orders" element={<WorkOrders />} />
              <Route path="work-orders/:id" element={<WorkOrderDetail />} />
              <Route path="reports" element={<Reports />} />
              <Route path="reports/new" element={<ReportForm />} />
              <Route path="reports/:id" element={<ReportDetail />} />
              <Route path="reports/:id/edit" element={<ReportForm />} />
              <Route path="production" element={<Production />} />
              <Route path="issues" element={<Issues />} />
              <Route path="progress" element={<OpsProgress />} />
              <Route path="documentation" element={<FieldDocs />} />
              <Route path="field" element={<FieldApp />} />
              <Route path="foreman" element={<Foreman />} />
            </Route>
            <Route path="resources" element={<ResLayout />}>
              <Route index element={<ResOverview />} />
              <Route path="people" element={<People />} />
              <Route path="crews" element={<Crews />} />
              <Route path="schedule" element={<Schedule />} />
              <Route path="equipment" element={<EquipmentPage />} />
              <Route path="fleet" element={<FleetPage />} />
              <Route path="materials" element={<MaterialsPage />} />
              <Route path="requests" element={<RequestsPage />} />
              <Route path="allocation" element={<Allocation />} />
            </Route>
            <Route path="ai" element={<AiLayout />}>
              <Route index element={<SmartChecks />} />
              <Route path="automations" element={<Automations />} />
              <Route path="notifications" element={<AiNotifications />} />
              <Route path="activity" element={<AiActivity />} />
              <Route path="setup" element={<AiSetup />} />
            </Route>
            <Route path="finance" element={<FinLayout />}>
              <Route index element={<FinOverview />} />
              <Route path="budgets" element={<Budgets />} />
              <Route path="costs" element={<Costs />} />
              <Route path="change-orders" element={<ChangeOrders />} />
              <Route path="revenue" element={<Revenue />} />
              <Route path="library" element={<Library />} />
              <Route path="data" element={<FinData />} />
            </Route>
            <Route path="quality" element={<QualityLayout />}>
              <Route index element={<Inspections />} />
              <Route path="deficiencies" element={<Deficiencies />} />
              <Route path="incidents" element={<Incidents />} />
              <Route path="closeout" element={<CloseoutPage />} />
            </Route>
            {SECTIONS.filter((s) => s.status === 'planned').map((s) => (
              <Route key={s.id} path={s.path} element={<SectionPlaceholder />} />
            ))}
            <Route path="*" element={<SectionPlaceholder />} />
          </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
