'use client';
// Make a video for the project with the person's own video tool: a key at a video service, or an MCP server of theirs.
// The command is written for their project and is theirs to edit. Nothing is made until they press Create, it is made
// and paid for at their own service, and the finished video can be played here and added to the page.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditorStore } from '@/store/editor';

interface Provider { id: string; label: string; keyHint: string; defaultModel: string; models: string[]; modelHelp: string }
interface Tool { id: string; name: string; kind: 'api' | 'mcp'; provider: string | null }
interface McpTool { name: string; description: string; promptInput: string | null; needsMore: string[]; likely: boolean }

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const;
const small = { padding: '6px 11px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const;
const primary = { ...small, background: 'var(--accent, var(--app-accent))', borderColor: 'var(--accent, var(--app-accent))', color: 'var(--app-text)' } as const;
const field = { width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' } as const;
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const;

async function call(url: string, body?: Record<string, unknown>) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined).catch(() => null);
  return { ok: !!res?.ok, data: ((await res?.json().catch(() => null)) ?? {}) as Record<string, unknown> };
}

export function VideoPanel({ projectId }: { projectId?: string }) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [tools, setTools] = useState<Tool[]>([]);
  const [toolId, setToolId] = useState('');
  const [connect, setConnect] = useState<'key' | 'mcp'>('key');
  const [keyForm, setKeyForm] = useState({ provider: 'replicate', key: '' });
  const [mcpForm, setMcpForm] = useState({ name: '', url: '', token: '' });
  const [model, setModel] = useState('');
  const [mcpTools, setMcpTools] = useState<McpTool[]>([]);
  const [mcpTool, setMcpTool] = useState('');
  const [command, setCommand] = useState('');
  const [phase, setPhase] = useState<'idle' | 'working' | 'done'>('idle');
  const [video, setVideo] = useState('');
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const run = useRef(0);

  const load = useCallback(async () => {
    const r = await call('/api/video-tools');
    setAvailable(r.ok && r.data.available === true);
    setProviders((r.data.providers as Provider[]) ?? []);
    const list = (r.data.tools as Tool[]) ?? [];
    setTools(list);
    setToolId(id => (list.some(t => t.id === id) ? id : list[0]?.id ?? ''));
  }, []);
  useEffect(() => { void load(); }, [load]);

  const tool = tools.find(t => t.id === toolId);
  const provider = providers.find(p => p.id === tool?.provider);
  useEffect(() => { if (provider) setModel(provider.defaultModel); }, [provider]);

  // The tools on an MCP server, so the person can choose the one that makes video.
  useEffect(() => {
    setMcpTools([]); setMcpTool('');
    if (!tool || tool.kind !== 'mcp') return;
    let live = true;
    void call('/api/video-tools', { action: 'tools', id: tool.id }).then(r => {
      if (!live) return;
      if (!r.ok) { setMessage({ bad: true, text: String(r.data.error ?? 'Could not read the tools on that server.') }); return; }
      const list = (r.data.tools as McpTool[]) ?? [];
      setMcpTools(list);
      setMcpTool((list.find(t => t.likely && t.promptInput && !t.needsMore.length) ?? list.find(t => t.promptInput && !t.needsMore.length))?.name ?? '');
    });
    return () => { live = false; };
  }, [tool?.id, tool?.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const suggest = useCallback(async () => {
    if (!projectId) return;
    setBusy('suggest');
    const r = await call('/api/video-tools', { action: 'suggest', projectId });
    if (r.ok && typeof r.data.command === 'string') setCommand(r.data.command);
    else setMessage({ bad: true, text: String(r.data.error ?? 'Could not write a command just now. Write your own.') });
    setBusy('');
  }, [projectId]);
  // A command written for the project is there from the start, ready to edit.
  useEffect(() => { if (tool && !command && phase === 'idle') void suggest(); }, [tool?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveKey = async () => {
    setBusy('key'); setMessage(null);
    const r = await call('/api/video-tools', { action: 'add_api', provider: keyForm.provider, key: keyForm.key.trim() });
    setBusy('');
    if (!r.ok) { setMessage({ bad: true, text: String(r.data.error ?? 'Could not save the key.') }); return; }
    setKeyForm(f => ({ ...f, key: '' }));
    await load();
    setToolId(String((r.data.tool as Tool | undefined)?.id ?? ''));
  };
  const saveMcp = async () => {
    setBusy('mcp'); setMessage(null);
    const r = await call('/api/mcp-connections', { action: 'add', name: mcpForm.name.trim(), url: mcpForm.url.trim(), token: mcpForm.token.trim() });
    setBusy('');
    if (!r.ok) { setMessage({ bad: true, text: String(r.data.error ?? 'Could not connect.') }); return; }
    setMcpForm({ name: '', url: '', token: '' });
    await load();
    setToolId(String((r.data.connection as { id?: string } | undefined)?.id ?? ''));
  };
  const remove = async (id: string) => {
    await call('/api/video-tools', { action: 'remove', id });
    await load();
  };

  const create = async () => {
    if (!projectId || !tool) return;
    const mine = ++run.current;
    setPhase('working'); setVideo(''); setMessage(null);
    const mcp = mcpTools.find(t => t.name === mcpTool);
    const r = await call('/api/video-tools', { action: 'create', projectId, id: tool.id, command, model: provider ? model : undefined, tool: mcpTool || undefined, input: mcp?.promptInput ?? undefined });
    if (run.current !== mine) return;
    if (!r.ok) { setPhase('idle'); setMessage({ bad: true, text: String(r.data.error ?? 'That did not work.') }); return; }
    if (r.data.state === 'done') { setVideo(String(r.data.url)); setPhase('done'); return; }
    if (r.data.state === 'noVideo') { setPhase('idle'); setMessage({ bad: true, text: `The tool answered, but no video came back: ${String(r.data.text).slice(0, 300)}` }); return; }
    const handle = String(r.data.handle ?? '');
    for (let i = 0; i < 150 && run.current === mine; i++) {
      await new Promise(res => setTimeout(res, 5000));
      if (run.current !== mine) return;
      const s = await call('/api/video-tools', { action: 'status', projectId, id: tool.id, handle });
      if (!s.ok) { setPhase('idle'); setMessage({ bad: true, text: String(s.data.error ?? 'Could not check the video.') }); return; }
      if (s.data.state === 'done') { setVideo(String(s.data.url)); setPhase('done'); return; }
      if (s.data.state === 'failed') { setPhase('idle'); setMessage({ bad: true, text: String(s.data.reason ?? 'The service could not make this video.') }); return; }
    }
    if (run.current === mine) { setPhase('idle'); setMessage({ bad: true, text: 'It is taking very long. Check your account at the service: the video may still arrive there.' }); }
  };
  useEffect(() => () => { run.current++; }, []);

  const addToPage = async () => {
    if (!projectId || !video) return;
    setBusy('add'); setMessage(null);
    try { sessionStorage.setItem(`wyber-video-${projectId}`, video); } catch { /* the video designs panel just will not be pre-filled */ }
    try {
      const store = useEditorStore.getState();
      const pages: Record<string, string> = {};
      for (const [path, file] of Object.entries(store.files as unknown as Record<string, { content?: string }>)) {
        if (/\.(tsx|jsx)$/.test(path) && !path.includes('wyber-') && typeof file?.content === 'string') pages[path] = file.content;
      }
      const res = await fetch('/api/projects/blocks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, id: 'VideoHero', video, files: pages }) });
      const data = await res.json();
      if (!res.ok) { setMessage({ bad: true, text: `${data.error || 'It could not be added.'} The video is kept: open Components and pick a video design to use it.` }); return; }
      store.pushCheckpoint('Before adding a video');
      const next: Record<string, unknown> = { ...useEditorStore.getState().files };
      for (const [path, content] of Object.entries(data.written as Record<string, string>)) next[path] = { path, content, language: 'typescript' };
      store.setFiles(next as never);
      setMessage({ bad: false, text: data.note || 'Added to your page as a video section.' });
    } catch { setMessage({ bad: true, text: 'Could not reach the server. Nothing was changed.' }); }
    finally { setBusy(''); }
  };

  if (!projectId) return <div style={{ padding: 16, ...note }}>Open a project to make a video for it.</div>;
  if (available === null) return <div style={{ padding: 16, ...note }}>Loading…</div>;
  if (!available) return <div style={{ padding: 16, ...note }}>Video tools are not switched on for this account yet.</div>;

  const snippet = `<video src="${video}" autoPlay muted loop playsInline style={{ width: '100%' }} />`;
  const chosen = mcpTools.find(t => t.name === mcpTool);
  const blocked = !tool || command.trim().length < 5 || phase === 'working' || (tool.kind === 'mcp' && (!chosen || !chosen.promptInput || chosen.needsMore.length > 0));

  return (
    <div style={{ padding: 14, fontSize: 13, color: 'var(--ide-text)' }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }}>Make a video with your own tool</div>
      <div style={{ ...note, marginBottom: 10 }}>Bring your key from a video service, or an MCP server. We write a command for your project; you edit it, press Create, and it is made at your account there. Nothing here uses your WyberAi credits.</div>

      {tools.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {tools.map(t => (
            <span key={t.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <button type="button" aria-pressed={t.id === toolId} style={{ ...small, borderColor: t.id === toolId ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)' }} onClick={() => setToolId(t.id)}>{t.name}</button>
              <button type="button" aria-label={`Remove ${t.name}`} style={{ ...small, padding: '5px 7px', color: 'var(--ide-text3)' }} onClick={() => remove(t.id)}>×</button>
            </span>
          ))}
        </div>
      )}

      {tool ? (
        <div style={box}>
          {provider && (
            <label style={{ display: 'block', marginBottom: 8 }}>
              <span style={note}>Model ({provider.modelHelp})</span>
              <input list="video-models" value={model} onChange={e => setModel(e.target.value)} style={{ ...field, marginTop: 4 }} aria-label="Model" />
              <datalist id="video-models">{provider.models.map(m => <option key={m} value={m} />)}</datalist>
            </label>
          )}
          {tool.kind === 'mcp' && (
            <div style={{ marginBottom: 8 }}>
              <span style={note}>Which tool makes the video?</span>
              <select value={mcpTool} onChange={e => setMcpTool(e.target.value)} style={{ ...field, marginTop: 4 }} aria-label="Tool">
                {mcpTools.length === 0 && <option value="">Reading the tools…</option>}
                {mcpTools.map(t => <option key={t.name} value={t.name}>{t.name}{t.needsMore.length ? ' (needs more inputs)' : ''}</option>)}
              </select>
              {chosen?.description ? <div style={{ ...note, marginTop: 4 }}>{chosen.description}</div> : null}
              {chosen && chosen.needsMore.length > 0 ? <div style={{ ...note, color: 'var(--app-bad)', marginTop: 4 }}>This tool also needs {chosen.needsMore.join(', ')}, which cannot be filled in here. Pick another.</div> : null}
              <div style={{ ...note, marginTop: 4 }}>This runs the tool you pick on your server, and it may change things there.</div>
            </div>
          )}
          <label style={{ display: 'block' }}>
            <span style={{ ...note, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              Your command (edit it freely)
              <button type="button" style={{ ...small, padding: '3px 8px' }} onClick={suggest} disabled={busy === 'suggest'}>{busy === 'suggest' ? 'Writing…' : 'Write one for my project'}</button>
            </span>
            <textarea value={command} onChange={e => setCommand(e.target.value)} rows={5} maxLength={1500} placeholder="Describe the video: what is shown, how the camera moves, the light." style={{ ...field, marginTop: 4, resize: 'vertical' }} aria-label="Video command" />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <button type="button" style={primary} disabled={blocked} onClick={create}>{phase === 'working' ? 'Making your video…' : 'Create video'}</button>
            <span style={note}>Made at {tool.name}. Cost is on your account there.</span>
          </div>
          {phase === 'working' && <div role="status" style={{ ...note, marginTop: 8 }}>This can take a few minutes. You can keep working; stay on this page.</div>}
        </div>
      ) : null}

      {video && (
        <div style={box}>
          <video src={video} controls playsInline muted loop style={{ width: '100%', borderRadius: 8, background: 'var(--app-on-solid)' }} aria-label="Your new video" />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <button type="button" style={primary} disabled={busy === 'add'} onClick={addToPage}>{busy === 'add' ? 'Adding…' : 'Add to my page'}</button>
            <button type="button" style={small} onClick={() => { void navigator.clipboard?.writeText(video); }}>Copy link</button>
            <button type="button" style={small} onClick={create} disabled={phase === 'working'}>Make another</button>
          </div>
          <details style={{ marginTop: 8 }}>
            <summary style={{ ...note, cursor: 'pointer' }}>Use it in code</summary>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, background: 'rgba(0,0,0,0.25)', padding: 8, borderRadius: 6, marginTop: 6 }}>{snippet}</pre>
            <button type="button" style={small} onClick={() => { void navigator.clipboard?.writeText(snippet); }}>Copy code</button>
          </details>
        </div>
      )}

      {message && <div role="status" style={{ ...note, color: message.bad ? 'var(--app-bad)' : 'var(--ide-text2)', marginBottom: 10 }}>{message.text}</div>}

      <div style={box}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>{tools.length ? 'Add another tool' : 'Connect your tool'}</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          <button type="button" aria-pressed={connect === 'key'} style={{ ...small, borderColor: connect === 'key' ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)' }} onClick={() => setConnect('key')}>A service key</button>
          <button type="button" aria-pressed={connect === 'mcp'} style={{ ...small, borderColor: connect === 'mcp' ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)' }} onClick={() => setConnect('mcp')}>An MCP server</button>
        </div>
        {connect === 'key' ? (
          <div style={{ display: 'grid', gap: 6 }}>
            <select value={keyForm.provider} onChange={e => setKeyForm(f => ({ ...f, provider: e.target.value }))} style={field} aria-label="Service">
              {providers.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <input type="password" autoComplete="off" value={keyForm.key} onChange={e => setKeyForm(f => ({ ...f, key: e.target.value }))} placeholder={providers.find(p => p.id === keyForm.provider)?.keyHint ?? 'API key'} style={field} aria-label="API key" />
            <div style={note}>Your key is kept encrypted and is only ever sent to that service. It is never shown again.</div>
            <button type="button" style={small} disabled={busy === 'key' || keyForm.key.trim().length < 8} onClick={saveKey}>{busy === 'key' ? 'Checking…' : 'Save key'}</button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            <input value={mcpForm.name} onChange={e => setMcpForm(f => ({ ...f, name: e.target.value }))} placeholder="A name, for example My video tool" style={field} aria-label="Name" />
            <input value={mcpForm.url} onChange={e => setMcpForm(f => ({ ...f, url: e.target.value }))} placeholder="https://your-server.example.com/mcp" style={field} aria-label="MCP server address" />
            <input type="password" autoComplete="off" value={mcpForm.token} onChange={e => setMcpForm(f => ({ ...f, token: e.target.value }))} placeholder="Access token (if it needs one)" style={field} aria-label="Access token" />
            <div style={note}>Connect only servers you trust. It must be on the public internet over https. If the tool takes longer than about a minute to answer, use a service key instead.</div>
            <button type="button" style={small} disabled={busy === 'mcp' || !mcpForm.name.trim() || !mcpForm.url.trim()} onClick={saveMcp}>{busy === 'mcp' ? 'Connecting…' : 'Connect'}</button>
          </div>
        )}
      </div>
    </div>
  );
}
