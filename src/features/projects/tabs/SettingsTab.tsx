import { useSession } from '@/core/company/SessionProvider';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { HEALTH } from '@/core/projects/meta';
import type { ProjectStatus } from '@/core/data/types';
import { ProjectForm, projectFieldsFromValues, valuesFromProject } from '../ProjectForm';
import type { TabProps } from '../shared';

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
    </div>
  );
}
