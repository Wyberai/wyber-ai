'use client';
import { useEffect, useMemo, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { customService, type CustomApi } from '@/lib/integrations/catalog';

// One-touch connect: choose a service (or describe any API, or any OpenAI-compatible AI), paste the key, and it is checked, saved to the vault
// and written into the project as a server function plus a small client. The key is never shown again and never reaches the app's browser code.
// Hidden while the feature is off (the server answers "not found").

type Svc = { id: string; name: string; group: string; does: string; kind: 'ai' | 'rest' | 'webhook'; secrets: { name: string; label: string; placeholder: string }[]; docs: string };
const card: React.CSSProperties = { padding: 12, borderRadius: 10, border: '1px solid var(--ide-border)', background: 'var(--bg-elevated)', fontSize: 13, color: 'var(--ide-text)', display: 'grid', gap: 8 };
const input: React.CSSProperties = { padding: '7px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'var(--bg-base, var(--app-bg))', color: 'var(--ide-text)', fontSize: 13, width: '100%' };
const btn: React.CSSProperties = { padding: '7px 12px', borderRadius: 7, border: '1px solid rgba(14,165,233,0.4)', background: 'rgba(14,165,233,0.12)', color: 'var(--app-accent)', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

export function OneTouchConnect({ projectId }: { projectId: string }) {
  const [services, setServices] = useState<Svc[] | null>(null);
  const [pick, setPick] = useState('');
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [custom, setCustom] = useState({ name: '', baseUrl: '', authKind: 'bearer', authName: '', allowPrefix: '/', testPath: '', kind: 'rest' as 'rest' | 'ai', methods: ['GET', 'POST'] as string[] });

  useEffect(() => {
    let live = true;
    fetch('/api/integrations').then(async r => { if (live && r.ok) setServices((await r.json()).services ?? []); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const isCustom = pick === 'custom';
  const svc = services?.find(s => s.id === pick);
  const fields = isCustom ? (custom.authKind === 'none' ? [] : [{ name: 'KEY', label: 'API key', placeholder: '' }]) : (svc?.secrets ?? []);
  const isAi = isCustom ? custom.kind === 'ai' : svc?.kind === 'ai';
  const groups = useMemo(() => [...new Set((services ?? []).map(s => s.group))], [services]);
  if (!services) return null;

  const body = (extra: Record<string, unknown>) => {
    const sec = isCustom ? (fields.length ? { __KEY__: secrets.KEY ?? '' } : {}) : secrets;
    return JSON.stringify({
      projectId, service: isCustom ? 'custom' : pick, secrets: sec, model,
      custom: isCustom ? { name: custom.name, baseUrl: custom.baseUrl, auth: { kind: custom.authKind, name: custom.authName || undefined }, allowPrefix: custom.allowPrefix, methods: custom.methods, testPath: custom.testPath || undefined, kind: custom.kind } : undefined,
      ...extra,
    });
  };
  // A custom service's key is kept under a name that includes its address; the same function the server uses works it out, so they cannot differ.
  const customKeyName = () => {
    try { return customService({ name: custom.name, baseUrl: custom.baseUrl, auth: { kind: custom.authKind as CustomApi['auth']['kind'] }, allowPrefix: '/', methods: ['GET'], kind: custom.kind }).secrets[0]?.name ?? 'KEY'; }
    catch { return 'KEY'; }
  };
  const send = async (extra: Record<string, unknown>) => {
    const raw = body(extra).replace('__KEY__', customKeyName());
    return fetch('/api/integrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw });
  };

  const check = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await send({ check: true }); const j = await r.json().catch(() => ({}));
      if (!r.ok) return setMsg({ ok: false, text: j.error || 'Could not check the key.' });
      setModels(j.models ?? []); if (j.models?.length && !model) setModel(j.models[0]);
      setMsg({ ok: true, text: j.checked ? 'The key works.' : 'This one cannot be tested without sending something, so it is saved as given.' });
    } catch { setMsg({ ok: false, text: 'Network error. Nothing was saved.' }); } finally { setBusy(false); }
  };
  const connect = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await send({}); const j = await r.json().catch(() => ({}));
      if (!r.ok) return setMsg({ ok: false, text: j.error || 'Could not connect.' });
      const s = useEditorStore.getState();
      if (j.files && Object.keys(j.files).length) s.setFiles({ ...s.files, ...j.files });
      setSecrets({}); setModels([]);
      setMsg({ ok: true, text: `${j.name} is connected. ${j.written?.length ?? 0} file${(j.written?.length ?? 0) === 1 ? '' : 's'} added. ${j.note}` });
    } catch { setMsg({ ok: false, text: 'Network error. Nothing was saved.' }); } finally { setBusy(false); }
  };
  const keyed = !!pick && (isCustom ? custom.name.trim().length > 1 && custom.baseUrl.startsWith('https://') : true) && fields.every(f => (secrets[f.name] ?? '').trim());
  const ready = keyed && (!isAi || !!model);

  return (
    <div style={card} data-testid="one-touch-connect">
      <strong>Connect any service in one touch</strong>
      <div style={{ color: 'var(--ide-text2)', fontSize: 12 }}>Pick a service or add your own API or AI. The key is checked, saved in your vault and used by a server function, never by the browser.</div>
      <select aria-label="Service" value={pick} style={input} onChange={e => { setPick(e.target.value); setSecrets({}); setModels([]); setModel(''); setMsg(null); }}>
        <option value="">Choose…</option>
        {groups.filter(g => g !== 'Any API').map(g => <optgroup key={g} label={g}>{services.filter(s => s.group === g).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
        <optgroup label="Anything else"><option value="custom">Any API or any OpenAI-compatible AI…</option></optgroup>
      </select>
      {svc && <div style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{svc.does}</div>}
      {isCustom && (
        <div style={{ display: 'grid', gap: 6 }}>
          <input aria-label="Name" placeholder="Name, for example Weather" style={input} value={custom.name} onChange={e => setCustom({ ...custom, name: e.target.value })} />
          <input aria-label="Address" placeholder="https://api.example.com/v1" style={input} value={custom.baseUrl} onChange={e => setCustom({ ...custom, baseUrl: e.target.value.trim() })} />
          <select aria-label="Type" style={input} value={custom.kind} onChange={e => setCustom({ ...custom, kind: e.target.value as 'rest' | 'ai' })}>
            <option value="rest">A normal API</option><option value="ai">An AI that speaks the OpenAI chat style</option>
          </select>
          <select aria-label="How the key is sent" style={input} value={custom.authKind} onChange={e => setCustom({ ...custom, authKind: e.target.value })}>
            <option value="bearer">Authorization: Bearer key</option><option value="header">In a header I name</option><option value="query">In the address as a parameter</option><option value="basic">Username and password (user:password)</option><option value="none">No key</option>
          </select>
          {(custom.authKind === 'header' || custom.authKind === 'query') && <input aria-label="Key name" placeholder={custom.authKind === 'header' ? 'Header name, for example X-API-Key' : 'Parameter name, for example api_key'} style={input} value={custom.authName} onChange={e => setCustom({ ...custom, authName: e.target.value.trim() })} />}
          {custom.kind === 'rest' && (
            <>
              <input aria-label="Allowed path" placeholder="Only allow paths starting with, for example /v1/" style={input} value={custom.allowPrefix} onChange={e => setCustom({ ...custom, allowPrefix: e.target.value.trim() })} />
              <input aria-label="Test path" placeholder="A read to test the key, for example /v1/me (optional)" style={input} value={custom.testPath} onChange={e => setCustom({ ...custom, testPath: e.target.value.trim() })} />
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12 }}>
                {METHODS.map(m => <label key={m}><input type="checkbox" checked={custom.methods.includes(m)} onChange={e => setCustom({ ...custom, methods: e.target.checked ? [...custom.methods, m] : custom.methods.filter(x => x !== m) })} /> {m}</label>)}
              </div>
            </>
          )}
        </div>
      )}
      {fields.map(f => (
        <input key={f.name} type="password" autoComplete="off" spellCheck={false} aria-label={f.label} placeholder={`${f.label}${f.placeholder ? `, for example ${f.placeholder}` : ''}`} style={input} value={secrets[f.name] ?? ''} onChange={e => setSecrets({ ...secrets, [f.name]: e.target.value })} />
      ))}
      {isAi && models.length > 0 && (
        <select aria-label="Model" style={input} value={model} onChange={e => setModel(e.target.value)}>{models.map(m => <option key={m} value={m}>{m}</option>)}</select>
      )}
      {pick && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" style={btn} disabled={busy || !keyed} onClick={check}>{busy ? 'Working…' : isAi && !models.length ? 'Check key and load models' : 'Check key'}</button>
          <button type="button" style={btn} disabled={busy || !ready} onClick={connect}>Connect</button>
        </div>
      )}
      {msg && <div role="status" style={{ fontSize: 12, color: msg.ok ? 'var(--app-ok)' : 'var(--app-bad)' }}>{msg.text}</div>}
    </div>
  );
}
