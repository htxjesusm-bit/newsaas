import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Paperclip, X } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import { starterRequirements, buildPhases } from '@/core/projects/templates';
import { DOC_CATEGORIES } from '@/core/projects/meta';
import type { DocCategory, Project, ProjectDocument } from '@/core/data/types';
import { Card } from '@/components/ui/Card';
import { PlaceholderTag } from '@/components/ui/Badge';
import { ProjectForm, emptyValues, projectFieldsFromValues, type ProjectFormValues } from './ProjectForm';

interface Pending { file: File; category: DocCategory }

export function NewProjectPage() {
  const { can, company, user, data, addProject } = useSession();
  const navigate = useNavigate();
  const [files, setFiles] = useState<Pending[]>([]);

  if (!can('projects.manage')) {
    return <div className="stack"><Card title="You can’t create projects">Your role does not include project management. Ask an administrator for access. <Link className="link" to="/projects">Back to projects</Link></Card></div>;
  }

  const submit = (v: ProjectFormValues) => {
    const f = projectFieldsFromValues(v);
    const id = uid('pj');
    const project: Project = { id, companyId: company.id, ...f, status: 'on_track', stage: 'planning', progress: 0, nextAction: 'Work through the readiness checklist' };
    const now = new Date().toISOString();
    const documents: ProjectDocument[] = files.map((p) => ({
      id: uid('dc'), name: p.file.name, category: p.category,
      revisions: [{ rev: 1, uploadedAt: now, uploadedBy: user.name, fileName: p.file.name, sizeBytes: p.file.size, url: URL.createObjectURL(p.file) }],
    }));
    addProject(project, {
      phases: buildPhases(f.startDate, f.dueDate, 0), milestones: [], quantities: [],
      requirements: starterRequirements(f.workType, f.startDate), documents, risks: [],
      team: [{ id: uid('tm'), staffId: f.managerId, name: data.staff.find((s) => s.id === f.managerId)?.name ?? '', role: 'Project Manager' }],
      activity: [{ id, at: now, by: user.name, text: 'Project created.' }],
    });
    navigate(`/projects/${id}`);
  };

  return (
    <div className="stack">
      <header className="page-head">
        <p className="eyebrow"><Link to="/projects" className="link">Projects</Link> / New</p>
        <h1>Create a project</h1>
        <p className="lede">Start with the basics. A standard readiness checklist is added for you to edit.</p>
      </header>
      <Card>
        <ProjectForm initial={emptyValues} submitLabel="Create project" onSubmit={submit}>
          <section className="form__docs">
            <h3>Project documents <span className="sub">(optional)</span></h3>
            <p className="sub">Plans, contracts, permits and photos. <PlaceholderTag>Session only</PlaceholderTag> Files stay in this browser tab and are not uploaded anywhere yet.</p>
            <label className="btn btn--secondary btn--sm file-btn"><Paperclip size={14} /> Choose files
              <input type="file" multiple hidden onChange={(e) => { const picked = [...(e.target.files ?? [])].map((file) => ({ file, category: 'Attachments' as DocCategory })); setFiles((f) => [...f, ...picked]); e.target.value = ''; }} />
            </label>
            <ul className="list">
              {files.map((p, i) => (
                <li key={i} className="list__item">
                  <span className="list__grow">{p.file.name}</span>
                  <select className="select" aria-label={`Category for ${p.file.name}`} value={p.category} onChange={(e) => setFiles((f) => f.map((x, j) => (j === i ? { ...x, category: e.target.value as DocCategory } : x)))}>
                    {DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <button type="button" className="icon-btn" aria-label={`Remove ${p.file.name}`} onClick={() => setFiles((f) => f.filter((_, j) => j !== i))}><X size={16} /></button>
                </li>
              ))}
            </ul>
          </section>
        </ProjectForm>
      </Card>
    </div>
  );
}
