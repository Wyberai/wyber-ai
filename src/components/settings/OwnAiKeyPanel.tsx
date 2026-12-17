'use client';
import { useEffect, useState } from 'react';

// "Use your own AI": for developers who would rather pay their AI company directly than spend credits. They pick the provider
// (Claude, OpenAI, Gemini and others), paste a key, and choose the model from the list the provider itself returns. The key is
// checked with the provider and stored encrypted; only its last four characters ever come back (see /api/own-key). The whole
// panel stays hidden while the feature is switched off (that route answers 404).

type ProviderRow = { id: string; label: string; needsAddress: boolean; defaultAddress?: string; keyHint: string };
type State = { kind: 'loading' } | { kind: 'off' } | { kind: 'ready'; saved: boolean; paused: boolean; hint: string | null; provider: string | null; model: string | null; providers: ProviderRow[] };

const box: React.CSSProperties = { background: 'var(--app-surface)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 20, marginTop: 20 };
const note: React.CSSProperties = { fontSize: 12, color: 'var(--app-text-3)', lineHeight: 1.6, margin: '6px 0 0' };
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(14,165,233,0.4)', background: 'rgba(14,165,233,0.12)', color: 'var(--app-accent)', fontSize: 13, fontWeight: 600, cursor: 'pointer' };
const field: React.CSSProperties = { flex: '1 1 260px', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--sg-line)', background: 'rgba(0,0,0,0.25)', color: 'var(--app-text)', fontSize: 13 };

export function OwnAiKeyPanel() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [provider, setProvider] = useState('anthropic');
  const [key, setKey] = useState('');
  const [address, setAddress] = useState('');
  const [models, setModels] = useState<string[] | null>(null);
  const [model, setModel] = useState('');
  const [useSaved, setUseSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch('/api/own-key').then(async r => {
      if (!live) return;
      if (!r.ok) return setState({ kind: 'off' });
      const j = await r.json();
      setState({ kind: 'ready', saved: !!j.saved, paused: j.paused === true, hint: j.hint ?? null, provider: j.provider ?? null, model: j.model ?? null, providers: j.providers ?? [] });
    }).catch(() => live && setState({ kind: 'off' }));
    return () => { live = false; };
  }, []);

  if (state.kind !== 'ready') return null;
  const providers = state.providers;
  const current = providers.find(p => p.id === provider);
  const isClaude = provider === 'anthropic';
  const label = (id: string | null) => providers.find(p => p.id === id)?.label.split(' (')[0] ?? 'your provider';

  const send = async (check: boolean) => {
    const r = await fetch('/api/own-key', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, key, model, baseUrl: address, check, useSaved }) });
    return { r, j: await r.json().catch(() => ({})) };
  };

  // "Change model": list the models for the key already saved, without pasting it again.
  const changeModel = async () => {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch('/api/own-key', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ useSaved: true, check: true }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setUseSaved(false); return setMessage({ ok: false, text: j.error || 'Could not check the key.' }); }
      setModels(j.models ?? []); setModel(state.model ?? '');
      setMessage({ ok: true, text: 'Choose the model you want, then save.' });
    } catch { setUseSaved(false); setMessage({ ok: false, text: 'Network error. Nothing was changed.' }); }
    finally { setBusy(false); }
  };

  const checkKey = async () => {
    setBusy(true); setMessage(null);
    try {
      const { r, j } = await send(true);
      if (!r.ok) return setMessage({ ok: false, text: j.error || 'Could not check the key.' });
      setModels(j.models ?? []);
      setModel(useSaved ? (state.model ?? '') : isClaude ? '' : (j.models?.[0] ?? ''));
      setMessage({ ok: true, text: 'The key works. Choose the model you want, then save.' });
    } catch { setMessage({ ok: false, text: 'Network error. Nothing was saved.' }); }
    finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true); setMessage(null);
    try {
      const { r, j } = await send(false);
      if (!r.ok) return setMessage({ ok: false, text: j.error || 'Could not save the key.' });
      setState({ ...state, saved: true, paused: false, hint: j.hint ?? null, provider: j.provider ?? provider, model: j.model ?? model });
      setKey(''); setModels(null); setModel(''); setUseSaved(false);
      setMessage({ ok: true, text: 'Saved. New builds and edits now run on your key and model.' });
    } catch { setMessage({ ok: false, text: 'Network error. Nothing was saved.' }); }
    finally { setBusy(false); }
  };

  const setPaused = async (paused: boolean) => {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch('/api/own-key', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paused }) });
      if (!r.ok) return setMessage({ ok: false, text: 'Could not change that. Nothing changed.' });
      setState({ ...state, paused });
      setMessage({ ok: true, text: paused ? 'Paused. Builds use your WyberAi credits. Your key stays saved.' : 'Resumed. Builds use your own key again and cost no credits.' });
    } catch { setMessage({ ok: false, text: 'Network error. Nothing changed.' }); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch('/api/own-key', { method: 'DELETE' });
      if (!r.ok) return setMessage({ ok: false, text: 'Could not remove the key.' });
      setState({ ...state, saved: false, paused: false, hint: null, provider: null, model: null });
      setMessage({ ok: true, text: 'Removed. Builds use credits again.' });
    } catch { setMessage({ ok: false, text: 'Network error. The key was not removed.' }); }
    finally { setBusy(false); }
  };

  const keyOk = key.trim().length >= 16 && (!current?.needsAddress || address.trim().length > 8);

  return (
    <div style={box} data-testid="own-ai-key-panel">
      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--app-text)' }}>Use your own AI</div>
      <p style={note}>
        Builds and edits run on your own account with the AI company you choose, and take no credits here. You pay them directly.
        Pictures are still made with our image service and still use credits. If your key runs out or is rejected, the build stops and says so;
        we never switch to ours. A model other than our default can build less reliably, so check the result. The key is stored encrypted and
        only its last four characters are ever shown.
      </p>
      {state.saved ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--app-ok)', fontWeight: 600 }}>
            {state.paused ? 'Paused, builds use your WyberAi credits. ' : 'Using '}{label(state.provider)}{state.model ? `, model ${state.model}` : ', WyberAi’s default model'}, key ending {state.hint}
          </span>
          <button type="button" style={btn} disabled={busy} onClick={() => { setUseSaved(true); setProvider(state.provider ?? 'anthropic'); setKey(''); setModels(null); void changeModel(); }}>Change model</button>
          <button type="button" style={btn} disabled={busy} onClick={() => void setPaused(!state.paused)}>{state.paused ? 'Use my key again' : 'Use WyberAi credits instead'}</button>
          <button type="button" style={{ ...btn, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.08)', color: 'var(--app-bad)' }} disabled={busy} onClick={remove}>Remove key</button>
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        <select aria-label="AI company" value={provider} style={{ ...field, flex: '0 1 240px' }} disabled={busy}
          onChange={e => { setProvider(e.target.value); setAddress(providers.find(p => p.id === e.target.value)?.defaultAddress ?? ''); setModels(null); setModel(''); setMessage(null); }}>
          {providers.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        {current?.needsAddress ? (
          <input type="url" spellCheck={false} value={address} onChange={e => { setAddress(e.target.value); setModels(null); }} placeholder="https://api.example.com/v1" aria-label="Service address" style={field} />
        ) : null}
        <input
          type="password" autoComplete="off" spellCheck={false} value={key} onChange={e => { setKey(e.target.value); setModels(null); setUseSaved(false); }}
          placeholder={state.saved ? 'Paste a new key to replace it' : `Paste your ${label(provider)} API key`}
          aria-label="API key" style={field}
        />
        <button type="button" style={btn} disabled={busy || !keyOk} onClick={checkKey}>{busy && !models ? 'Checking…' : 'Check key'}</button>
      </div>
      {models ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <select aria-label="Model" value={model} onChange={e => setModel(e.target.value)} style={{ ...field, flex: '1 1 260px' }} disabled={busy}>
            {isClaude ? <option value="">WyberAi’s default (recommended)</option> : null}
            {models.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <input value={model} onChange={e => setModel(e.target.value.trim())} placeholder="or type a model name" aria-label="Model name" spellCheck={false} style={{ ...field, flex: '1 1 200px' }} />
          <button type="button" style={btn} disabled={busy || (!isClaude && !model)} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      ) : null}
      {message ? <p role="status" style={{ ...note, color: message.ok ? 'var(--app-ok)' : 'var(--app-bad)' }}>{message.text}</p> : null}
    </div>
  );
}
