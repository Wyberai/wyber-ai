'use client';
import { useEffect, useState } from 'react';
import type { ReadOnlyTool } from '@/lib/mcp-client/client';

interface Connection { id: string; name: string; url: string }

const input = { width: '100%', padding: '7px 9px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'var(--bg-elevated)', color: 'var(--ide-text)', fontSize: 12 } as const;

async function call(body: Record<string, unknown>) {
  const res = await fetch('/api/mcp-connections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!res?.ok, data: (await res?.json().catch(() => null)) ?? {} };
}

/** The user's MCP servers. They run one read-only tool at a time and decide whether to keep what it returns. */
export function McpConnections({ onAdd }: { onAdd: (source: string, tool: string, text: string) => void }) {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', url: '', token: '' });
  const [active, setActive] = useState<{ connection: Connection; tools: ReadOnlyTool[]; hidden: number } | null>(null);
  const [toolName, setToolName] = useState('');
  const [args, setArgs] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ text: string; cut: boolean; tool: string; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    fetch('/api/mcp-connections').then(r => (r.ok ? r.json() : { available: false })).then(d => { if (d.available) setConnections(d.connections); }).catch(() => {});
  }, []);

  // Hidden until it can really load and save.
  if (!connections) return null;

  const work = async (fn: () => Promise<void>) => { setBusy(true); setMessage(''); await fn(); setBusy(false); };

  const add = () => work(async () => {
    const { ok, data } = await call({ action: 'add', ...form });
    if (!ok) return setMessage(data.error ?? 'Could not connect');
    setConnections(list => [...(list ?? []), data.connection]);
    setForm({ name: '', url: '', token: '' });
  });
  const showTools = (connection: Connection) => work(async () => {
    setActive(null); setResult(null); setToolName('');
    const { ok, data } = await call({ action: 'tools', id: connection.id });
    if (!ok) return setMessage(data.error ?? 'Could not read its tools');
    setActive({ connection, tools: data.tools, hidden: data.hidden });
  });
  const remove = (id: string) => work(async () => {
    const { ok, data } = await call({ action: 'remove', id });
    if (!ok) return setMessage(data.error ?? 'Could not remove it');
    setConnections(list => (list ?? []).filter(c => c.id !== id)); setActive(null); setResult(null);
  });
  const tool = active?.tools.find(t => t.name === toolName);
  const run = () => work(async () => {
    if (!active || !tool) return;
    setResult(null);
    const { ok, data } = await call({ action: 'run', id: active.connection.id, tool: tool.name, args });
    if (!ok) return setMessage(data.error ?? 'The tool did not run');
    if (!data.text) return setMessage('The tool returned no text.');
    setResult({ ...data, tool: tool.name, source: active.connection.name });
  });
  const missing = !!tool?.inputs.some(i => i.required && !args[i.name]);

  return (
    <div style={{ flexShrink: 0, maxHeight: '60%', overflowY: 'auto', borderTop: '1px solid var(--ide-border)', padding: '10px 14px' }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ide-text)', fontSize: 12, fontWeight: 700, textAlign: 'left' }}>
        <span>Outside tools (MCP){connections.length ? ` · ${connections.length}` : ''}</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--ide-text2)' }}>
          <p style={{ margin: 0, lineHeight: 1.5 }}>Fetch information from your MCP server into this project. Only tools the server marks read-only can run, one at a time, when you press Run. WyberAi cannot check that claim, so connect only servers you trust.</p>
          {connections.map(c => (
            <div key={c.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ide-text)' }}>{c.name}</span>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => showTools(c)} style={{ fontSize: 12 }}>Tools</button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => remove(c.id)} aria-label={`Remove ${c.name}`} style={{ fontSize: 12 }}>Remove</button>
            </div>
          ))}
          {active && (
            <div style={{ border: '1px solid var(--ide-border)', borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <select aria-label="Tool" value={toolName} onChange={e => { setToolName(e.target.value); setArgs({}); setResult(null); }} style={input}>
                <option value="">{active.tools.length ? 'Choose a tool…' : 'No read-only tools'}</option>
                {active.tools.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
              </select>
              {active.hidden > 0 && <span>{active.hidden} tool{active.hidden === 1 ? ' is' : 's are'} hidden because not marked read-only.</span>}
              {tool && (
                <>
                  {tool.description && <span>{tool.description}</span>}
                  {tool.inputs.map(i => <input key={i.name} aria-label={i.name} placeholder={`${i.name}${i.required ? ' (needed)' : ''}`} title={i.description} value={args[i.name] ?? ''} onChange={e => setArgs(a => ({ ...a, [i.name]: e.target.value }))} style={input} />)}
                  <button type="button" className="btn btn-primary" disabled={busy || missing} onClick={run} style={{ fontSize: 12 }}>{busy ? 'Working…' : 'Run once'}</button>
                </>
              )}
              {result && (
                <>
                  <pre style={{ margin: 0, maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: 'var(--bg-elevated)', borderRadius: 6, padding: 8, color: 'var(--ide-text)' }}>{result.text}</pre>
                  {result.cut && <span>Only the first part is shown and can be added.</span>}
                  <span>Read it first. What you add is sent with later builds of this project.</span>
                  <button type="button" className="btn btn-ghost" onClick={() => { onAdd(result.source, result.tool, result.text); setResult(null); setMessage('Added to project knowledge.'); }} style={{ fontSize: 12 }}>Add to project knowledge</button>
                </>
              )}
            </div>
          )}
          <input aria-label="Connection name" placeholder="Name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={input} />
          <input aria-label="Server address" placeholder="https://example.com/mcp" value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} style={input} />
          <input aria-label="Access token (optional)" type="password" autoComplete="off" placeholder="Access token (optional)" value={form.token} onChange={e => setForm(f => ({ ...f, token: e.target.value }))} style={input} />
          <button type="button" className="btn btn-ghost" disabled={busy || !form.name || !form.url} onClick={add} style={{ fontSize: 12 }}>Connect</button>
          {message && <span role="status">{message}</span>}
        </div>
      )}
    </div>
  );
}
