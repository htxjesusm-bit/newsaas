import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ActivityEntry, Company, DashboardData, Membership, Project, ProjectPlan, Task, User } from '@/core/data/types';
import { uid } from '@/core/ids';
import { demoRepository } from '@/core/data/repository';
import { supabaseRepository } from '@/core/data/supabaseRepository';
import { authConfigured } from '@/core/auth/supabase';
import { Onboarding } from '@/features/auth/Onboarding';

const repo = authConfigured ? supabaseRepository : demoRepository;
import type { FieldCapture, GisFeature } from '@/core/gis/types';
import type { FiberData } from '@/core/fiber/types';
import { can as canRole, type Permission, type Role } from '@/core/auth/permissions';

const ACTIVE_KEY = 'fiberops.activeCompanyId';

type Entry = Membership & { company: Company };

interface SessionValue {
  user: User;
  isDemo: boolean;
  memberships: Entry[];
  company: Company;
  role: Role;
  switchCompany: (companyId: string) => void;
  can: (p: Permission) => boolean;
  data: DashboardData;
  toggleTask: (id: string) => void;
  decideApproval: (id: string, decision: 'approved' | 'rejected') => void;
  addProject: (project: Project, plan: ProjectPlan) => void;
  updateProject: (id: string, patch: Partial<Project>, activity?: string) => void;
  updatePlan: (id: string, fn: (plan: ProjectPlan) => ProjectPlan, activity?: string) => void;
  addTask: (task: Omit<Task, 'id' | 'companyId' | 'done'>) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  addFeature: (f: Omit<GisFeature, 'id' | 'companyId' | 'history'>, note: string) => string;
  updateFeature: (id: string, patch: Partial<GisFeature>, note: string) => void;
  /** Applies a change to this company's fiber records (session only; no backend). */
  updateFiber: (fn: (f: FiberData) => FiberData) => void;
  /** Applies any change to this company's data (session only; no backend). Prefer the typed section hooks. */
  update: (fn: (d: DashboardData) => DashboardData) => void;
  addCapture: (c: Omit<FieldCapture, 'id' | 'companyId' | 'at' | 'by' | 'sync'>) => void;
}

const logTo = (plan: ProjectPlan, by: string, text: string): ProjectPlan => {
  const entry: ActivityEntry = { id: uid('ac'), at: new Date().toISOString(), by, text };
  return { ...plan, activity: [entry, ...plan.activity] };
};

const Ctx = createContext<SessionValue | null>(null);

export const useSession = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside <SessionProvider>');
  return v;
};

/**
 * Loads the signed-in user and their companies, then the active company's data.
 * Authentication is NOT implemented: the repository returns a demo user.
 * Company data is held in state keyed by company id, so switching companies
 * discards the previous company's records instead of merging them.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<{ user: User; memberships: Entry[] } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem(ACTIVE_KEY));
  const [loaded, setLoaded] = useState<{ companyId: string; data: DashboardData } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const user = await repo.getCurrentUser();
        setBoot({ user, memberships: await repo.listMemberships(user.id) });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load your account');
      }
    })();
  }, [attempt]);

  const current = boot?.memberships.find((m) => m.companyId === activeId) ?? boot?.memberships[0];
  const currentId = current?.companyId;

  useEffect(() => {
    if (!currentId) return;
    let cancelled = false;
    repo.getDashboard(currentId).then(
      (data) => { if (!cancelled) setLoaded({ companyId: currentId, data }); },
      (e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load company data'); },
    );
    return () => { cancelled = true; };
  }, [currentId]);

  const reload = useCallback((companyId?: string) => {
    if (companyId) { localStorage.setItem(ACTIVE_KEY, companyId); setActiveId(companyId); }
    setBoot(null); setLoaded(null); setAttempt((n) => n + 1);
  }, []);

  const switchCompany = useCallback((id: string) => {
    localStorage.setItem(ACTIVE_KEY, id);
    setActiveId(id);
  }, []);

  const mutate = useCallback((fn: (d: DashboardData) => DashboardData) => {
    setLoaded((l) => (l ? { ...l, data: fn(l.data) } : l));
  }, []);

  const value = useMemo<SessionValue | null>(() => {
    if (!boot || !current || !loaded || loaded.companyId !== current.companyId) return null;
    return {
      user: boot.user,
      isDemo: repo.isDemo,
      memberships: boot.memberships,
      company: current.company,
      role: current.role,
      switchCompany,
      can: (p) => canRole(current.role, p),
      data: loaded.data,
      toggleTask: (id) => mutate((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) })),
      addProject: (project, plan) => mutate((d) => ({ ...d, projects: [project, ...d.projects], plans: { ...d.plans, [project.id]: plan } })),
      updateProject: (id, patch, text) => mutate((d) => ({
        ...d,
        projects: d.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        plans: text && d.plans[id] ? { ...d.plans, [id]: logTo(d.plans[id], boot.user.name, text) } : d.plans,
      })),
      updatePlan: (id, fn, text) => mutate((d) => {
        const plan = d.plans[id];
        if (!plan) return d;
        const next = fn(plan);
        return { ...d, plans: { ...d.plans, [id]: text ? logTo(next, boot.user.name, text) : next } };
      }),
      addTask: (t) => mutate((d) => ({ ...d, tasks: [{ ...t, id: uid('t'), companyId: current.companyId, done: false }, ...d.tasks] })),
      updateTask: (id, patch) => mutate((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      addFeature: (f, note) => {
        const id = uid('g');
        mutate((d) => ({ ...d, gis: { ...d.gis, features: [{ ...f, id, companyId: current.companyId, history: [{ at: new Date().toISOString(), by: boot.user.name, text: note }] }, ...d.gis.features] } }));
        return id;
      },
      updateFeature: (id, patch, note) => mutate((d) => ({ ...d, gis: { ...d.gis, features: d.gis.features.map((x) => (x.id === id ? { ...x, ...patch, history: [{ at: new Date().toISOString(), by: boot.user.name, text: note }, ...x.history] } : x)) } })),
      addCapture: (c) => mutate((d) => ({ ...d, gis: { ...d.gis, captures: [{ ...c, id: uid('cap'), companyId: current.companyId, at: new Date().toISOString(), by: boot.user.name, sync: 'session_only' }, ...d.gis.captures] } })),
      update: mutate,
      updateFiber: (fn) => mutate((d) => ({ ...d, fiber: fn(d.fiber) })),
      decideApproval: (id, decision) => mutate((d) => ({ ...d, approvals: d.approvals.map((a) => (a.id === id ? { ...a, status: decision } : a)) })),
    };
  }, [boot, current, loaded, switchCompany, mutate]);

  if (boot && boot.memberships.length === 0) return <Onboarding user={boot.user} onDone={reload} />;
  if (error) return <div className="boot-screen" role="alert">{error}</div>;
  if (!value) return <div className="boot-screen" role="status">Loading workspace…</div>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
