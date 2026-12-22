import { localTestMode } from '@/config/runtime';
import { normalizeChanged } from '@/core/data/normalize';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ActivityEntry, Company, DashboardData, Membership, Project, ProjectPlan, StaffMember, Task, User } from '@/core/data/types';
import type { FieldCapture, GisFeature, GisImport } from '@/core/gis/types';
import type { FiberData } from '@/core/fiber/types';
import { uid } from '@/core/ids';
import { localTestRepository } from '@/core/data/repository';
import { emptyDashboard, supabaseRepository, supabaseTransport } from '@/core/data/supabaseRepository';
import { Outbox, STORAGE_PREFIX, type SyncState } from '@/core/data/sync';
import { can as canRole, type Permission, type Role } from '@/core/auth/permissions';
import { primeAccess } from '@/features/billing/client';
import { Onboarding } from '@/features/auth/Onboarding';
import { BootScreen } from '@/components/ui/BrandMark';

const repo = localTestMode ? localTestRepository : supabaseRepository;
const ACTIVE_KEY = `${STORAGE_PREFIX}activeCompanyId`;

type Entry = Membership & { company: Company };

interface SessionValue {
  user: User;
  /** Automated-test workspace only: nothing is saved. Always false in real deployments. */
  isLocal: boolean;
  memberships: Entry[];
  company: Company;
  role: Role;
  switchCompany: (companyId: string) => void;
  can: (p: Permission) => boolean;
  data: DashboardData;
  /** Save state of local changes (always "saved" in the local test workspace). */
  sync: SyncState;
  /** Last change the server refused, shown to the user; cleared by dismissSyncError. */
  syncError: string | null;
  dismissSyncError: () => void;
  /** Reloads company data from the server (pending local changes are kept). */
  refresh: () => void;
  /** Reloads memberships, e.g. after accepting an invitation. */
  reload: (companyId?: string) => void;
  toggleTask: (id: string) => void;
  addProject: (project: Project, plan: ProjectPlan) => void;
  updateProject: (id: string, patch: Partial<Project>, activity?: string) => void;
  /** Removes a project and its plan. Linked records in other sections are kept and show as unlinked. */
  deleteProject: (id: string) => void;
  updatePlan: (id: string, fn: (plan: ProjectPlan) => ProjectPlan, activity?: string) => void;
  addTask: (task: Omit<Task, 'id' | 'companyId' | 'done'>) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  addFeature: (f: Omit<GisFeature, 'id' | 'companyId' | 'history'>, note: string) => string;
  updateFeature: (id: string, patch: Partial<GisFeature>, note: string) => void;
  /** Adds many new map records at once (imports). Never replaces existing records. Returns the new ids. */
  addFeatures: (fs: Omit<GisFeature, 'id' | 'companyId' | 'history'>[], note: string) => string[];
  deleteFeature: (id: string) => void;
  /** Saves an import: its new records plus one data-source entry, in a single change. Returns the new record ids. */
  recordImport: (batch: Omit<GisImport, 'companyId' | 'importedAt' | 'importedBy' | 'importedByUserId'>, fs: Omit<GisFeature, 'id' | 'companyId' | 'history'>[]) => string[];
  /** Deletes the records an import created (records edited since are deleted too) and marks the import removed. */
  removeImport: (id: string) => void;
  updateCapture: (id: string, patch: Partial<FieldCapture>) => void;
  /** Removes a field record. Map records that cite it as evidence keep the evidence and get a history note. */
  deleteCapture: (id: string) => void;
  updateFiber: (fn: (f: FiberData) => FiberData) => void;
  /** Applies any change to this company's data; changes are saved automatically. Prefer the typed section hooks. */
  update: (fn: (d: DashboardData) => DashboardData) => void;
  addCapture: (c: Omit<FieldCapture, 'id' | 'companyId' | 'at' | 'by' | 'sync'>) => string;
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
 * Every change goes through `mutate`; a diff of the change is queued in a persistent outbox and saved to
 * `company_records` (see core/data/sync.ts). Switching companies discards the previous company's data.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<{ user: User; memberships: Entry[] } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem(ACTIVE_KEY));
  const [loaded, setLoaded] = useState<{ companyId: string; data: DashboardData } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [fetchNo, setFetchNo] = useState(0);
  const [sync, setSync] = useState<SyncState>({ status: 'saved', pending: 0 });
  const [syncError, setSyncError] = useState<string | null>(null);
  const outbox = useRef<Outbox | null>(null);
  const synced = useRef<DashboardData | null>(null);
  /**
   * The company opened last time is asked for together with the list of companies, so somebody who comes back waits for
   * the server once and not twice. It is used only when the list confirms that company, and only for the first load; the
   * database gives nobody the records of a company they do not belong to.
   */
  const early = useRef<{ companyId: string; fetchNo: number; data: Promise<DashboardData> } | null>(null);

  useEffect(() => {
    const last = repo.isLocal ? null : localStorage.getItem(ACTIVE_KEY);
    if (last) {
      const data = repo.getDashboard(last);
      data.catch(() => {}); // told to the user by whoever uses it
      early.current = { companyId: last, fetchNo, data };
      primeAccess(last);
    }
    (async () => {
      try {
        const [user, memberships] = await Promise.all([repo.getCurrentUser(), repo.currentUserId().then((id) => repo.listMemberships(id))]);
        setBoot({ user, memberships });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load your account');
      }
    })();
  }, [attempt]);

  const current = boot?.memberships.find((m) => m.companyId === activeId) ?? boot?.memberships[0];
  const currentId = current?.companyId;
  const userId = boot?.user.id;

  // One outbox per company and user; it outlives reloads through localStorage.
  useEffect(() => {
    if (!currentId || !userId || repo.isLocal) return;
    const box = new Outbox(`${STORAGE_PREFIX}outbox.${userId}.${currentId}`, supabaseTransport(currentId), setSync,
      (message) => { setSyncError(message); setFetchNo((n) => n + 1); });
    outbox.current = box;
    const online = () => void box.flush();
    addEventListener('online', online);
    void box.flush();
    return () => { removeEventListener('online', online); box.dispose(); if (outbox.current === box) outbox.current = null; };
  }, [currentId, userId]);

  useEffect(() => {
    if (!currentId) return;
    let cancelled = false;
    if (!repo.isLocal) {
      primeAccess(currentId);
      try { localStorage.setItem(ACTIVE_KEY, currentId); } catch { /* storage full or blocked: the next visit asks in turn, as before */ }
    }
    const asked = early.current;
    // With changes still to be sent, the answer may be from before they were saved: then the records are asked for again.
    const usable = asked && asked.companyId === currentId && asked.fetchNo === fetchNo && !outbox.current?.pending;
    (usable ? asked.data : repo.getDashboard(currentId)).then(
      (server) => {
        if (cancelled) return;
        const data = outbox.current ? outbox.current.overlay(server, emptyDashboard) : server;
        synced.current = data;
        setLoaded({ companyId: currentId, data });
      },
      (e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load company data'); },
    );
    return () => { cancelled = true; };
  }, [currentId, fetchNo]);

  // Queue whatever changed since the last saved snapshot.
  useEffect(() => {
    if (!loaded || loaded.companyId !== currentId) return;
    if (synced.current && synced.current !== loaded.data) outbox.current?.track(synced.current, loaded.data);
    synced.current = loaded.data;
  }, [loaded, currentId]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if ((outbox.current?.pending ?? 0) > 0) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);

  const reload = useCallback((companyId?: string) => {
    if (companyId) { localStorage.setItem(ACTIVE_KEY, companyId); setActiveId(companyId); }
    setBoot(null); setLoaded(null); setAttempt((n) => n + 1);
  }, []);

  const switchCompany = useCallback((id: string) => {
    localStorage.setItem(ACTIVE_KEY, id);
    early.current = null;
    synced.current = null;
    setActiveId(id);
  }, []);

  const mutate = useCallback((fn: (d: DashboardData) => DashboardData) => {
    // Smart capitalization is applied here, once, to the records this change created or edited (core/data/normalize.ts).
    setLoaded((l) => (l ? { ...l, data: normalizeChanged(l.data, fn(l.data)) } : l));
  }, []);

  /**
   * People shown in project pickers (manager, team, assignees): stored staff plus the signed-in user, so a brand-new company can assign work immediately.
   * Derived for display only; the stored `staff` collection is never overwritten with it.
   */
  const view = useMemo(() => {
    if (!loaded || !boot || !current) return null;
    const d = loaded.data;
    const MANAGERS = ['owner', 'admin', 'project_manager'];
    const people: StaffMember[] = [...d.staff];
    const has = (id: string) => people.some((p) => p.id === id);
    if (!has(boot.user.id)) people.unshift({ id: boot.user.id, companyId: current.companyId, name: boot.user.name, title: 'You', canManageProjects: MANAGERS.includes(current.role) });
    return { ...d, staff: people };
  }, [loaded, boot, current]);

  const value = useMemo<SessionValue | null>(() => {
    if (!boot || !current || !loaded || !view || loaded.companyId !== current.companyId) return null;
    return {
      user: boot.user,
      isLocal: repo.isLocal,
      memberships: boot.memberships,
      company: current.company,
      role: current.role,
      switchCompany,
      can: (p) => canRole(current.role, p),
      data: view,
      sync,
      syncError,
      dismissSyncError: () => setSyncError(null),
      refresh: () => setFetchNo((n) => n + 1),
      reload,
      toggleTask: (id) => mutate((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) })),
      addProject: (project, plan) => mutate((d) => ({ ...d, projects: [project, ...d.projects], plans: { ...d.plans, [project.id]: plan } })),
      updateProject: (id, patch, text) => mutate((d) => ({
        ...d,
        projects: d.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        plans: text && d.plans[id] ? { ...d.plans, [id]: logTo(d.plans[id], boot.user.name, text) } : d.plans,
      })),
      deleteProject: (id) => mutate((d) => {
        const plans = { ...d.plans };
        delete plans[id];
        return { ...d, projects: d.projects.filter((p) => p.id !== id), plans };
      }),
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
        mutate((d) => ({ ...d, gis: { ...d.gis, features: [{ ...f, id, companyId: current.companyId, createdAt: f.createdAt ?? new Date().toISOString(), history: [{ at: new Date().toISOString(), by: boot.user.name, text: note }] }, ...d.gis.features] } }));
        return id;
      },
      updateFeature: (id, patch, note) => mutate((d) => ({ ...d, gis: { ...d.gis, features: d.gis.features.map((x) => (x.id === id ? { ...x, ...patch, history: [{ at: new Date().toISOString(), by: boot.user.name, text: note }, ...x.history] } : x)) } })),
      addFeatures: (fs, note) => {
        const at = new Date().toISOString();
        const made = fs.map((f) => ({ ...f, id: uid('g'), companyId: current.companyId, createdAt: f.createdAt ?? at, history: [{ at, by: boot.user.name, text: note }] }));
        mutate((d) => ({ ...d, gis: { ...d.gis, features: [...made, ...d.gis.features] } }));
        return made.map((m) => m.id);
      },
      deleteFeature: (id) => mutate((d) => ({ ...d, gis: { ...d.gis, features: d.gis.features.filter((x) => x.id !== id) } })),
      recordImport: (batch, fs) => {
        const at = new Date().toISOString();
        const note = `Imported from ${batch.name} (${batch.format}) by ${boot.user.name}.`;
        const made = fs.map((f) => ({ ...f, importId: batch.id, id: uid('g'), companyId: current.companyId, createdAt: f.createdAt ?? at, history: [{ at, by: boot.user.name, text: note }] }));
        const entry: GisImport = { ...batch, companyId: current.companyId, importedAt: at, importedBy: boot.user.name, importedByUserId: boot.user.id };
        mutate((d) => ({ ...d, gis: { ...d.gis, features: [...made, ...d.gis.features], imports: [entry, ...(d.gis.imports ?? [])] } }));
        return made.map((m) => m.id);
      },
      removeImport: (id) => mutate((d) => ({ ...d, gis: { ...d.gis, features: d.gis.features.filter((x) => x.importId !== id),
        imports: (d.gis.imports ?? []).map((x) => (x.id === id ? { ...x, status: 'removed' as const, removedAt: new Date().toISOString(), removedBy: boot.user.name } : x)) } })),
      updateCapture: (id, patch) => mutate((d) => ({ ...d, gis: { ...d.gis, captures: d.gis.captures.map((x) => (x.id === id ? { ...x, ...patch } : x)) } })),
      deleteCapture: (id) => mutate((d) => {
        const c = d.gis.captures.find((x) => x.id === id);
        if (!c) return d;
        const at = new Date().toISOString();
        const note = `Field record ${id} (${c.type}, captured by ${c.by} on ${c.at.slice(0, 10)}) was removed by ${boot.user.name}. The evidence it provided is kept on this record.`;
        return { ...d, gis: { ...d.gis,
          captures: d.gis.captures.filter((x) => x.id !== id),
          features: d.gis.features.map((f) => (f.evidence?.some((e) => e.captureId === id) || f.id === c.featureId && c.review === 'approved' ? { ...f, history: [{ at, by: boot.user.name, text: note }, ...f.history] } : f)),
        } };
      }),
      addCapture: (c) => {
        const id = uid('cap');
        mutate((d) => ({ ...d, gis: { ...d.gis, captures: [{ ...c, id, companyId: current.companyId, at: new Date().toISOString(), by: boot.user.name, byUserId: boot.user.id, review: 'pending' }, ...d.gis.captures] } }));
        return id;
      },
      update: mutate,
      updateFiber: (fn) => mutate((d) => ({ ...d, fiber: fn(d.fiber) })),
    };
  }, [boot, current, loaded, view, switchCompany, mutate, sync, syncError, reload]);

  if (boot && boot.memberships.length === 0) return <Onboarding user={boot.user} onDone={reload} />;
  if (error) return <div className="boot-screen" role="alert">{error} <button className="link" onClick={() => { setError(null); reload(); }}>Try again</button></div>;
  if (!value) return <BootScreen>Loading workspace…</BootScreen>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
