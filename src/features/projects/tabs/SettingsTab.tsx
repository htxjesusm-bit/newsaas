import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { toRows } from '@/core/data/collections';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { HEALTH } from '@/core/projects/meta';
import type { ProjectStatus } from '@/core/data/types';
import { ProjectForm, projectFieldsFromValues, valuesFromProject } from '../ProjectForm';
import type { TabProps } from '../shared';

/** Records in other modules that point at this project (tasks, reports, costs, map features, …). */
function useLinkedRecords(projectId: string) {
  const { data } = useSession();
  return useMemo(() => toRows(data).filter((r) => r.collection !== 'projects' && r.collection !== 'plans'
    && (r.data as { projectId?: string } | null)?.projectId === projectId).length, [data, projectId]);
}

export function SettingsTab({ project, canManage }: TabProps) {
  const { updateProject } = useSession();
  return (
    <div className="stack">
      {!canManage && <p className="notice">Your role can view these settings but not change them.</p>}
      <Card title="Project details" subtitle="Changes apply to this project everywhere in the app">
        <ProjectForm key={JSON.stringify(valuesFromProject(project))} initial={valuesFromProject(project)} submitLabel="Save changes" disabled={!canManage}
          onSubmit={(v) => updateProject(project.id, projectFieldsFromValues(v), 'Project details updated.')} />
      </Card>
      <Card title="Schedule health" subtitle="How the project is tracking against its schedule">
        <Field label="Health">
          <select className="select" disabled={!canManage} value={project.status} onChange={(e) => updateProject(project.id, { status: e.target.value as ProjectStatus }, `Schedule health set to ${HEALTH[e.target.value as ProjectStatus].label}.`)}>
            {Object.entries(HEALTH).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
      </Card>
      {canManage && <ArchiveCard project={project} />}
    </div>
  );
}

function ArchiveCard({ project }: Pick<TabProps, 'project'>) {
  const { updateProject, deleteProject, can } = useSession();
  const linked = useLinkedRecords(project.id);
  const [confirm, setConfirm] = useState(false);
  const [typed, setTyped] = useState('');
  const navigate = useNavigate();
  const archived = !!project.archivedAt;
  const canDelete = can('company.settings') && linked === 0;
  return (
    <Card title="Archive or delete" subtitle="Archiving hides the project from active lists and keeps every record. You can restore it anytime.">
      <div className="row-actions">
        {archived
          ? <Button onClick={() => updateProject(project.id, { archivedAt: undefined }, 'Project restored from archive.')}>Restore project</Button>
          : <Button onClick={() => updateProject(project.id, { archivedAt: new Date().toISOString() }, 'Project archived.')}>Archive project</Button>}
        {can('company.settings') && <Button variant="danger" disabled={!canDelete} onClick={() => setConfirm(true)}>Delete permanently</Button>}
      </div>
      {can('company.settings') && linked > 0 && <p className="sub">This project has {linked} linked record{linked === 1 ? '' : 's'} (tasks, reports, costs, map or fiber records), so it can only be archived. This protects your history.</p>}
      {confirm && (
        <Modal title="Delete project permanently?" onClose={() => { setConfirm(false); setTyped(''); }}
          footer={<><Button onClick={() => { setConfirm(false); setTyped(''); }}>Cancel</Button>
            <Button variant="danger" disabled={typed.trim() !== project.name.trim()} onClick={() => { deleteProject(project.id); navigate('/projects'); }}>Delete project</Button></>}>
          <p>This removes <strong>{project.name}</strong> and its plan, documents list and activity history. It cannot be undone.</p>
          <Field label={`Type the project name to confirm`}><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></Field>
        </Modal>
      )}
    </Card>
  );
}
