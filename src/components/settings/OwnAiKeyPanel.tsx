'use client';
import { useEffect, useState } from 'react';

// "Use your own Claude key": for developers who would rather pay Anthropic directly than spend credits. The key is checked with
// Anthropic and stored encrypted; only its last four characters ever come back (see /api/own-key). The whole panel stays hidden
// while the feature is switched off (that route answers 404).

type State = { kind: 'loading' } | { kind: 'off' } | { kind: 'ready'; saved: boolean; hint: string | null };

const box: React.CSSProperties = { background: '#0d141e', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 20, marginTop: 20 };
const note: React.CSSProperties = { fontSize: 12, color: '#8797ab', lineHeight: 1.6, margin: '6px 0 0' };
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(14,165,233,0.4)', background: 'rgba(14,165,233,0.12)', color: '#0EA5E9', fontSize: 13, fontWeight: 600, cursor: 'pointer' };

export function OwnAiKeyPanel() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch('/api/own-key').then(async r => {
      if (!live) return;
      if (!r.ok) return setState({ kind: 'off' });
      const j = await r.json();
      setState({ kind: 'ready', saved: !!j.saved, hint: j.hint ?? null });
    }).catch(() => live && setState({ kind: 'off' }));
    return () => { live = false; };
  }, []);

  if (state.kind !== 'ready') return null;

  const save = async () => {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch('/api/own-key', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setMessage({ ok: false, text: j.error || 'Could not save the key.' });
      setState({ kind: 'ready', saved: true, hint: j.hint ?? null }); setKey('');
      setMessage({ ok: true, text: 'Saved. New builds and edits now run on your key.' });
    } catch { setMessage({ ok: false, text: 'Network error. Nothing was saved.' }); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch('/api/own-key', { method: 'DELETE' });
      if (!r.ok) return setMessage({ ok: false, text: 'Could not remove the key.' });
      setState({ kind: 'ready', saved: false, hint: null });
      setMessage({ ok: true, text: 'Removed. Builds use credits again.' });
    } catch { setMessage({ ok: false, text: 'Network error. The key was not removed.' }); }
    finally { setBusy(false); }
  };

  return (
    <div style={box} data-testid="own-ai-key-panel">
      <div style={{ fontSize: 15, fontWeight: 700, color: '#fafafa' }}>Use your own Claude key</div>
      <p style={note}>
        Builds and edits run on your own Anthropic account and take no credits here. You pay Anthropic directly. Pictures are still made
        with our image service and still use credits. If your key runs out or is rejected, the build stops and says so; we never switch to
        our key. The key is stored encrypted and only its last four characters are ever shown.
      </p>
      {state.saved ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: '#22c55e', fontWeight: 600 }}>Using your key ending {state.hint}</span>
          <button type="button" style={{ ...btn, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.08)', color: '#f87171' }} disabled={busy} onClick={remove}>Remove key</button>
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        <input
          type="password" autoComplete="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)}
          placeholder={state.saved ? 'Paste a new key to replace it' : 'Paste your Claude API key'}
          aria-label="Claude API key"
          style={{ flex: '1 1 260px', padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(0,0,0,0.25)', color: '#fafafa', fontSize: 13 }}
        />
        <button type="button" style={btn} disabled={busy || key.trim().length < 20} onClick={save}>{busy ? 'Checking…' : 'Check and save'}</button>
      </div>
      {message ? <p role="status" style={{ ...note, color: message.ok ? '#22c55e' : '#f87171' }}>{message.text}</p> : null}
    </div>
  );
}
