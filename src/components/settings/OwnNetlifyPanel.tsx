'use client';
import { useEffect, useState } from 'react';

// "Your Netlify account": save a Netlify access token so a project's page can be sent to YOUR Netlify. Hidden until Netlify is switched on
// (/api/hosting then lists it). Only the last four characters of the token ever come back.

type Host = { id: string; tokenUrl: string; saved: boolean; hint: string | null };

const box: React.CSSProperties = { background: 'var(--app-surface)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 20, marginTop: 20 };
const note: React.CSSProperties = { fontSize: 12, color: 'var(--app-text-3)', lineHeight: 1.6, margin: '6px 0 0' };
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(14,165,233,0.4)', background: 'rgba(14,165,233,0.12)', color: 'var(--app-accent)', fontSize: 13, fontWeight: 600, cursor: 'pointer' };
const field: React.CSSProperties = { flex: '1 1 260px', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--sg-line)', background: 'rgba(0,0,0,0.25)', color: 'var(--app-text)', fontSize: 13 };

export function OwnNetlifyPanel() {
  const [host, setHost] = useState<Host | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => fetch('/api/hosting').then(async r => { if (r.ok) setHost(((await r.json()).hosts ?? []).find((h: Host) => h.id === 'netlify') ?? null); }).catch(() => {});
  useEffect(() => { void load(); }, []);
  if (!host) return null;

  const save = async () => {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch('/api/hosting', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ host: 'netlify', token }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setMessage({ ok: false, text: j.error || 'Could not save the token.' });
      setToken(''); await load();
      setMessage({ ok: true, text: `Saved${j.username ? ` for ${j.username}` : ''}. A project can now be sent to your Netlify from its GitHub panel.` });
    } catch { setMessage({ ok: false, text: 'Network error. Nothing was saved.' }); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch('/api/hosting?host=netlify', { method: 'DELETE' });
      if (!r.ok) return setMessage({ ok: false, text: 'Could not remove the token.' });
      await load(); setMessage({ ok: true, text: 'Removed.' });
    } catch { setMessage({ ok: false, text: 'Network error. The token was not removed.' }); }
    finally { setBusy(false); }
  };

  return (
    <div style={box} data-testid="own-netlify-panel">
      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--app-text)' }}>Your Netlify account</div>
      <p style={note}>
        Send a project&apos;s page to your own Netlify as one static page. Nothing is hosted by us and nothing is charged. It has no server functions or database
        connection, and a project with a secret key in its shipped code is refused. Create a token at{' '}
        <a href={host.tokenUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--app-accent)' }}>Netlify, personal access tokens</a> with a short expiry you can renew.
      </p>
      {host.saved ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--app-ok)', fontWeight: 600 }}>Netlify connected, token ending {host.hint}</span>
          <button type="button" style={{ ...btn, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.08)', color: 'var(--app-bad)' }} disabled={busy} onClick={remove}>Remove token</button>
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        <input type="password" autoComplete="off" spellCheck={false} value={token} onChange={e => setToken(e.target.value)}
          placeholder={host.saved ? 'Paste a new token to replace it' : 'Paste your Netlify token'} aria-label="Netlify token" style={field} />
        <button type="button" style={btn} disabled={busy || token.trim().length < 20} onClick={save}>{busy ? 'Saving…' : 'Check and save'}</button>
      </div>
      {message ? <p role="status" style={{ ...note, color: message.ok ? 'var(--app-ok)' : 'var(--app-bad)' }}>{message.text}</p> : null}
    </div>
  );
}
