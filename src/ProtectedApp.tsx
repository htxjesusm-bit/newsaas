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
import { Route, Routes } from 'react-router-dom';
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
import { RequireAuth } from '@/features/auth/Protected';
import { AccountSettings } from '@/features/auth/AccountSettings';
import { Billing } from '@/features/billing/Billing';
import { SectionPlaceholder } from '@/features/sections/SectionPlaceholder';

const DataOps = lazy(() => import('@/features/dataops/DataOps'));
const ResearchPage = lazy(() => import('@/features/research/ResearchPage').then((m) => ({ default: m.ResearchPage })));
const MappingPage = lazy(() => import('@/features/mapping/MappingPage').then((m) => ({ default: m.MappingPage })));

/** The signed-in application. Loaded on demand, so the public landing page stays small and fast. */
export default function ProtectedApp() {
  return (
    <Routes>
          <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="account" element={<AccountSettings />} />
            <Route path="billing" element={<Billing />} />
            <Route path="research" element={<Suspense fallback={<p className="empty" role="status">Loading…</p>}><ResearchPage /></Suspense>} />
            <Route path="data-ops" element={<Suspense fallback={<p className="empty" role="status">Loading…</p>}><DataOps /></Suspense>} />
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
  );
}
