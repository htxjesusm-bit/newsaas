import { useState } from 'react';
import { AlertTriangle, Link2, Loader2, RefreshCw, Unplug } from 'lucide-react';
import { api } from '@/features/billing/client';
import { Badge } from '@/components/ui/Badge';
import { LAYER_BY_ID } from '@/core/gis/meta';
import type { CloudState } from './useReferenceData';

const LINE_TYPES = ['water', 'sewer', 'storm', 'gas', 'pipeline', 'electric', 'telecom', 'fiber_route', 'utility'] as const;
const POINT_TYPES = ['water', 'sewer', 'storm', 'gas', 'electric', 'telecom', 'utility', 'pole', 'handhole', 'vault', 'cabinet'] as const;
type Choice = { id: string; mapId: string; mapName: string; title: string; geometry: 'line' | 'point' | null; type: string; suggested: { layer: string; noun: string } | null };
type Row = Choice & { on: boolean; layer: string; noun: string };

/**
 * GIS Cloud connection for the company: owners and admins connect an API key (kept on the server, never shown
 * again), choose which map layers appear on the Ractify map and as which utility type, check and disconnect.
 */
export function GisCloudPanel({ companyId, cloud, onChanged }: { companyId: string; cloud: CloudState | null; onChanged: () => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [check, setCheck] = useState<{ title: string; ok: boolean; total?: number; error?: string }[] | null>(null);
  const call = async <T,>(label: string, body: Record<string, unknown>): Promise<T | null> => {
    setBusy(label); setMsg(null);
    try { return await api<T>('/api/gis/public', { method: 'POST', body: { companyId, ...body } }); }
    catch (e) { setMsg({ tone: 'err', text: (e as Error).message || 'GIS Cloud request failed.' }); return null; }
    finally { setBusy(''); }
  };
  const connect = async () => {
    const r = await call<{ maps: number }>('connect', { action: 'cloud_connect', apiKey: key.trim() });
    if (r) { setKey(''); setMsg({ tone: 'ok', text: `Connected. GIS Cloud lists ${r.maps} map${r.maps === 1 ? '' : 's'} for this key. Choose the layers to show.` }); onChanged(); void browse(); }
  };
  const browse = async () => {
    const r = await call<{ layers: Choice[] }>('browse', { action: 'cloud_browse' });
    if (!r) return;
    const current = new Map((cloud?.layers ?? []).map((l) => [l.id, l]));
    setRows(r.layers.map((c) => { const cur = current.get(c.id); return { ...c, on: !!cur?.enabled, layer: cur?.layer ?? c.suggested?.layer ?? '', noun: cur?.noun ?? c.suggested?.noun ?? c.title }; }));
  };
  const save = async () => {
    const chosen = (rows ?? []).filter((r) => r.on || (cloud?.layers ?? []).some((l) => l.id === r.id));
    const missing = chosen.find((r) => r.on && !r.layer);
    if (missing) { setMsg({ tone: 'err', text: `Choose a utility type for “${missing.title}”.` }); return; }
    const r = await call('save', { action: 'cloud_layers', layers: chosen.filter((x) => x.layer).map((x) => ({ id: x.id, layer: x.layer, noun: x.noun, enabled: x.on })) });
    if (r) { setRows(null); setMsg({ tone: 'ok', text: 'Layers saved. They load on the map from neighborhood zoom.' }); onChanged(); }
  };
  const runCheck = async () => { const r = await call<{ layers: { title: string; ok: boolean; total?: number; error?: string }[] }>('check', { action: 'cloud_check' }); if (r) { setCheck(r.layers); onChanged(); } };
  const disconnect = async () => {
    if (!window.confirm('Disconnect GIS Cloud? The API key and layer choices are removed from Ractify. Nothing changes in GIS Cloud.')) return;
    if (await call('disconnect', { action: 'cloud_disconnect' })) { setRows(null); setCheck(null); setMsg({ tone: 'ok', text: 'GIS Cloud disconnected.' }); onChanged(); }
  };

  const enabled = (cloud?.layers ?? []).filter((l) => l.enabled);
  return (
    <section className="gstack gcard" aria-label="GIS Cloud">
      <div className="ghead-row"><h4 className="gh">GIS Cloud</h4>{cloud && <Badge tone={cloud.connected ? 'success' : 'neutral'} dot>{cloud.connected ? 'Connected' : 'Not connected'}</Badge>}</div>
      <p className="gsub">Your company’s own GIS Cloud maps on the Ractify map. Only your company sees them. Records show as Records-based: being in GIS Cloud is not field verification.</p>
      {!cloud && <p className="gsub"><Loader2 size={13} className="spin" /> Checking GIS Cloud connection…</p>}
      {cloud?.setupNeeded && <p className="gwarn"><AlertTriangle size={13} /> {cloud.setupNeeded}</p>}
      {cloud?.error && <p className="gwarn"><AlertTriangle size={13} /> {cloud.error}</p>}
      {msg && <p className={msg.tone === 'err' ? 'gwarn' : 'gnote'} role={msg.tone === 'err' ? 'alert' : 'status'}>{msg.text}</p>}

      {cloud && !cloud.connected && !cloud.setupNeeded && (cloud.canManage ? (
        <form className="gstack" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
          <label className="gfield">GIS Cloud API key
            <input className="input" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste the key" aria-describedby="gc-key-help" />
          </label>
          <p id="gc-key-help" className="gsub">In GIS Cloud: My Account → API Access → Add key. Ractify checks the key with GIS Cloud, keeps it on its server only and never shows it again.</p>
          <button className="btn btn--primary btn--sm" type="submit" disabled={!key.trim() || !!busy}>{busy === 'connect' ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />} Connect</button>
        </form>
      ) : <p className="gsub">An owner or admin can connect your company’s GIS Cloud account.</p>)}

      {cloud?.connected && (
        <>
          {enabled.length ? <ul className="gplain">{enabled.map((l) => <li key={l.id}><b>{l.title}</b> <span className="gsub">({l.mapName}) as {LAYER_BY_ID[l.layer as keyof typeof LAYER_BY_ID]?.label ?? l.layer}, {l.geometry === 'line' ? 'lines' : 'points'}</span></li>)}</ul>
            : <p className="gsub">No GIS Cloud layers are on the map yet.{cloud.canManage ? ' Choose layers below.' : ''}</p>}
          {cloud.canManage && (cloud.lastError || cloud.lastOkAt) && <p className="gsub">{cloud.lastOkAt ? `Last successful request ${new Date(cloud.lastOkAt).toLocaleString()}.` : ''}{cloud.lastError && cloud.lastErrorAt ? ` Last problem ${new Date(cloud.lastErrorAt).toLocaleString()}: ${cloud.lastError}` : ''}</p>}
          {cloud.canManage && (
            <div className="gbtns">
              <button className="btn btn--secondary btn--sm" onClick={() => void browse()} disabled={!!busy}>{busy === 'browse' ? <Loader2 size={14} className="spin" /> : null} Choose layers</button>
              <button className="btn btn--secondary btn--sm" onClick={() => void runCheck()} disabled={!!busy || !enabled.length}>{busy === 'check' ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Check connection</button>
              <button className="btn btn--ghost btn--sm" onClick={() => void disconnect()} disabled={!!busy}><Unplug size={14} /> Disconnect</button>
            </div>
          )}
          {check && <ul className="gplain" aria-label="Connection check">{check.map((c) => <li key={c.title}>{c.title}: {c.ok ? <Badge tone="success">Answering</Badge> : <Badge tone="danger">Problem</Badge>} <span className="gsub">{c.ok ? (c.total !== undefined ? `${c.total.toLocaleString()} features in GIS Cloud` : 'answering') : c.error}</span></li>)}</ul>}
          {rows && (
            <section className="gstack" aria-label="GIS Cloud layers">
              {rows.length === 0 && <p className="gsub">This key can read no map layers in GIS Cloud.</p>}
              {rows.map((r, i) => {
                const set = (p: Partial<Row>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...p } : x)));
                const types = r.geometry === 'point' ? POINT_TYPES : LINE_TYPES;
                return (
                  <div key={r.id} className="grefsrc">
                    <label className="grow-row"><input type="checkbox" checked={r.on} disabled={!r.geometry} onChange={(e) => set({ on: e.target.checked })} />
                      <span><b>{r.title}</b><br /><span className="gsub">{r.mapName} · {r.geometry ? (r.geometry === 'line' ? 'lines' : 'points') : `${r.type || 'area'} layer: not offered (areas such as service boundaries are not utility lines)`}</span></span></label>
                    {r.geometry && <label className="gfield">Utility type<select className="select" value={r.layer} onChange={(e) => set({ layer: e.target.value, on: r.on || !!e.target.value })}>
                      <option value="">Choose…</option>{types.map((t) => <option key={t} value={t}>{LAYER_BY_ID[t]?.label ?? t}</option>)}</select>
                      {r.suggested && <span className="gsub">Suggested from the layer name: {LAYER_BY_ID[r.suggested.layer as keyof typeof LAYER_BY_ID]?.label ?? r.suggested.layer}. Check it is right.</span>}</label>}
                  </div>
                );
              })}
              <div className="gbtns"><button className="btn btn--primary btn--sm" onClick={() => void save()} disabled={!!busy}>{busy === 'save' ? <Loader2 size={14} className="spin" /> : null} Save layers</button><button className="btn btn--ghost btn--sm" onClick={() => setRows(null)}>Cancel</button></div>
            </section>
          )}
        </>
      )}
    </section>
  );
}
