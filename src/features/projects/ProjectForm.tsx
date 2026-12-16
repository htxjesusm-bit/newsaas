import { useRef, useState, type FormEvent } from 'react';
import { LocateFixed } from 'lucide-react';
import type { Project, WorkType } from '@/core/data/types';
import { WORK_TYPES } from '@/core/projects/meta';
import { useSession } from '@/core/company/SessionProvider';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { AddressInput } from '@/components/ui/AddressInput';
import { locateForRecord } from '@/config/map';
import { parseAddressLabel } from '@/core/address';
import { DescriptionField } from './DescriptionField';

export interface ProjectFormValues {
  name: string; client: string; address: string; location: string; lat: string; lng: string;
  workType: WorkType; scope: string; startDate: string; endDate: string; managerId: string;
}

export const valuesFromProject = (p: Project): ProjectFormValues => ({
  name: p.name, client: p.client, address: p.address, location: p.location,
  lat: p.gps ? String(p.gps.lat) : '', lng: p.gps ? String(p.gps.lng) : '',
  workType: p.workType, scope: p.scope,
  startDate: p.startDate, endDate: p.dueDate, managerId: p.managerId ?? '',
});

export const emptyValues: ProjectFormValues = {
  name: '', client: '', address: '', location: '', lat: '', lng: '', workType: 'Directional Boring',
  scope: '', startDate: '', endDate: '', managerId: '',
};

/** Converts validated form values into project fields. */
export function projectFieldsFromValues(v: ProjectFormValues) {
  const hasGps = v.lat.trim() !== '' && v.lng.trim() !== '';
  return {
    name: v.name.trim(), client: v.client.trim(), address: v.address.trim(), location: v.location.trim(),
    workType: v.workType, scope: v.scope.trim(),
    startDate: v.startDate, dueDate: v.endDate, managerId: v.managerId || undefined,
    gps: hasGps ? { lat: Number(v.lat), lng: Number(v.lng) } : undefined,
  };
}

function validate(v: ProjectFormValues) {
  const e: Partial<Record<keyof ProjectFormValues, string>> = {};
  if (!v.name.trim()) e.name = 'Enter a project name.';
  if (!v.client.trim()) e.client = 'Enter the customer.';
  if (!v.address.trim()) e.address = 'Enter the project address.';
  if (!v.location.trim()) e.location = 'Enter city and state, e.g. Katy, TX.';
  if (!v.startDate) e.startDate = 'Choose a start date.';
  if (!v.endDate) e.endDate = 'Choose an end date.';
  else if (v.startDate && v.endDate < v.startDate) e.endDate = 'End date must be on or after the start date.';
  if (!v.managerId) e.managerId = 'Assign a project manager.';
  const hasLat = v.lat.trim() !== '', hasLng = v.lng.trim() !== '';
  if (hasLat !== hasLng) e.lat = 'Enter both latitude and longitude, or leave both empty.';
  else if (hasLat && (!(Math.abs(Number(v.lat)) <= 90) || !(Math.abs(Number(v.lng)) <= 180))) e.lat = 'Latitude must be -90 to 90 and longitude -180 to 180.';
  return e;
}

export function ProjectForm({ initial, submitLabel, onSubmit, children, disabled }: {
  initial: ProjectFormValues; submitLabel: string; onSubmit: (v: ProjectFormValues) => void; children?: React.ReactNode; disabled?: boolean;
}) {
  const { data } = useSession();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<ReturnType<typeof validate>>({});
  const [geoMsg, setGeoMsg] = useState('');
  const set = <K extends keyof ProjectFormValues>(k: K, val: ProjectFormValues[K]) => setV((s) => ({ ...s, [k]: val }));
  const managers = data.staff.filter((s) => s.canManageProjects);
  const customers = [...new Set(data.projects.map((p) => p.client))];
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs = validate(v);
    setErrors(errs);
    if (Object.keys(errs).length === 0) onSubmit(v);
    else document.querySelector<HTMLElement>('.field__error')?.scrollIntoView({ block: 'center' });
  };

  /** A chosen address fills street, city and state, then looks up coordinates that may be saved with the project. */
  const lookup = useRef(0);
  const pickAddress = async (label: string) => {
    const p = parseAddressLabel(label);
    const address = p?.street || label;
    setV((s) => ({ ...s, address, location: p?.cityState ?? s.location, lat: '', lng: '' }));
    setErrors((e) => ({ ...e, address: undefined, location: p ? undefined : e.location }));
    const me = ++lookup.current;
    setGeoMsg('Finding the coordinates of this address…');
    try {
      const at = await locateForRecord(p ? `${address}, ${p.cityState} ${p.zip}`.trim() : label);
      if (me !== lookup.current) return;
      if (at) setV((s) => (s.lat || s.lng ? s : { ...s, lat: at[0].toFixed(6), lng: at[1].toFixed(6) }));
      setGeoMsg(at ? 'Coordinates filled in from OpenStreetMap. Check them if the exact spot matters.' : 'No coordinates on record for this address. You can add them, or leave them empty.');
    } catch { if (me === lookup.current) setGeoMsg('Coordinates could not be looked up. You can add them, or leave them empty.'); }
  };
  const pickCity = (label: string) => { set('location', parseAddressLabel(label)?.cityState ?? label); setErrors((e) => ({ ...e, location: undefined })); };

  const useMyLocation = () => {
    if (!navigator.geolocation) { setGeoMsg('This browser cannot provide a location.'); return; }
    setGeoMsg('Requesting location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => { set('lat', pos.coords.latitude.toFixed(6)); set('lng', pos.coords.longitude.toFixed(6)); setGeoMsg('Location captured from this device.'); },
      () => setGeoMsg('Location was blocked or unavailable. Enter coordinates manually.'),
    );
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <fieldset className="form__grid" disabled={disabled}>
        <Field label="Project name *" error={errors.name}><input className="input" value={v.name} onChange={(e) => set('name', e.target.value)} autoFocus /></Field>
        <Field label="Customer *" error={errors.client}>
          <input className="input" list="customers" value={v.client} onChange={(e) => set('client', e.target.value)} />
          <datalist id="customers">{customers.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <AddressInput label="Street address *" kind="address" error={errors.address} value={v.address} placeholder="Start typing an address" onChange={(x) => { lookup.current++; set('address', x); }} onPick={(l) => void pickAddress(l)} />
        <AddressInput label="City, State *" kind="city" error={errors.location} value={v.location} placeholder="Katy, TX" onChange={(x) => set('location', x)} onPick={pickCity} />
        <Field label="Latitude" error={errors.lat} hint="Optional. Decimal degrees."><input className="input" inputMode="decimal" value={v.lat} onChange={(e) => set('lat', e.target.value)} /></Field>
        <Field label="Longitude"><input className="input" inputMode="decimal" value={v.lng} onChange={(e) => set('lng', e.target.value)} /></Field>
        <div className="field field--wide geo-row">
          <Button size="sm" icon={<LocateFixed size={14} />} onClick={useMyLocation}>Use my current location</Button>
          <span className="sub" role="status">{geoMsg}</span>
        </div>
        <Field label="Project type *">
          <select className="select" value={v.workType} onChange={(e) => set('workType', e.target.value as WorkType)}>{WORK_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </Field>
        <Field label="Project manager *" error={errors.managerId}>
          <select className="select" value={v.managerId} onChange={(e) => set('managerId', e.target.value)}>
            <option value="">Choose a manager</option>
            {managers.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.title}</option>)}
          </select>
        </Field>
        <Field label="Start date *" error={errors.startDate}><input className="input" type="date" value={v.startDate} onChange={(e) => set('startDate', e.target.value)} /></Field>
        <Field label="End date *" error={errors.endDate}><input className="input" type="date" value={v.endDate} onChange={(e) => set('endDate', e.target.value)} /></Field>
        <DescriptionField value={v.scope} onChange={(x) => set('scope', x)} disabled={disabled} />
      </fieldset>
      {children}
      <div className="form__actions">
        <Button type="submit" variant="primary" disabled={disabled || (!dirty && submitLabel.startsWith('Save'))}>{submitLabel}</Button>
        {Object.keys(errors).length > 0 && <span className="text-danger" role="alert">Please fix the highlighted fields.</span>}
      </div>
    </form>
  );
}
