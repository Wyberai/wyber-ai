'use client';
import { useEffect, useState } from 'react';

// "Your own hosting": give WyberAi a Vercel access token and a project can be deployed straight into YOUR Vercel account, instead of ours.
// The token is checked with Vercel and stored encrypted; only its last four characters ever come back (see /api/hosting). The panel stays
// hidden while the own-keys feature is switched off (that route answers 404).

type Host = { id: string; label: string; tokenUrl: string; where: string; saved: boolean; hint: string | null };
type State = { kind: 'loading' } | { kind: 'off' } | { kind: 'ready'; hosts: Host[] };

const box: React.CSSProperties = { background: 'var(--app-surface)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 20, marginTop: 20 };
const note: React.CSSProperties = { fontSize: 12, color: 'var(--app-text-3)', lineHeight: 1.6, margin: '6px 0 0' };
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(14,165,233,0.4)', background: 'rgba(14,165,233,0.12)', color: 'var(--app-accent)', fontSize: 13, fontWeight: 600, cursor: 'pointer' };
const field: React.CSSProperties = { flex: '1 1 260px', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--sg-line)', background: 'rgba(0,0,0,0.25)', color: 'var(--app-text)', fontSize: 13 };

export function OwnHostingPanel() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [token, setToken] = useState('');
  const [teams, setTeams] = useState<Array<{ id: string; name: string }> | null>(null);
  const [teamId, setTeamId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => fetch('/api/hosting').then(async r => (r.ok ? setState({ kind: 'ready', hosts: (await r.json()).hosts ?? [] }) : setState({ kind: 'off' }))).catch(() => setState({ kind: 'off' }));
  useEffect(() => { void load(); }, []);

  if (state.kind !== 'ready') return null;
  const vercel = state.hosts.find(h => h.id === 'vercel');
  if (!vercel) return null;

  const send = async (check: boolean) => {
    const r = await fetch('/api/hosting', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ host: 'vercel', token, teamId, check }) });
    return { r, j: await r.json().catch(() => ({})) };
  };

  const checkToken = async () => {
    setBusy(true); setMessage(null);
    try {
      const { r, j } = await send(true);
      if (!r.ok) return setMessage({ ok: false, text: j.error || 'Could not check the token.' });
      setTeams(j.teams ?? []);
      setMessage({ ok: true, text: `The token works${j.username ? ` for ${j.username}` : ''}. Choose where to deploy, then save.` });
    } catch { setMessage({ ok: false, text: 'Network error. Nothing was saved.' }); }
    finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true); setMessage(null);
    try {
      const { r, j } = await send(false);
      if (!r.ok) return setMessage({ ok: false, text: j.error || 'Could not save the token.' });
      setToken(''); setTeams(null); setTeamId('');
      await load();
      setMessage({ ok: true, text: 'Saved. A project can now be deployed to your Vercel account from its GitHub panel.' });
    } catch { setMessage({ ok: false, text: 'Network error. Nothing was saved.' }); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch('/api/hosting?host=vercel', { method: 'DELETE' });
      if (!r.ok) return setMessage({ ok: false, text: 'Could not remove the token.' });
      await load();
      setMessage({ ok: true, text: 'Removed. Deploys to your account stop until you add a token again.' });
    } catch { setMessage({ ok: false, text: 'Network error. The token was not removed.' }); }
    finally { setBusy(false); }
  };

  return (
    <div style={box} data-testid="own-hosting-panel">
      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--app-text)' }}>Your own hosting</div>
      <p style={note}>
        Deploy a project straight into your own Vercel account. Nothing is hosted by us and nothing is charged. Your saved settings (such as email or
        payment keys) go with the deploy, and a project that has a secret key in its shipped code is refused. The token is stored encrypted and only
        its last four characters are ever shown. Create one at <a href={vercel.tokenUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--app-accent)' }}>vercel.com/account/tokens</a>
        {' '}with a short expiry you can renew.
      </p>
      {vercel.saved ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--app-ok)', fontWeight: 600 }}>Vercel connected, token ending {vercel.hint}</span>
          <button type="button" style={{ ...btn, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.08)', color: 'var(--app-bad)' }} disabled={busy} onClick={remove}>Remove token</button>
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        <input type="password" autoComplete="off" spellCheck={false} value={token} onChange={e => { setToken(e.target.value); setTeams(null); }}
          placeholder={vercel.saved ? 'Paste a new token to replace it' : 'Paste your Vercel token'} aria-label="Vercel token" style={field} />
        <button type="button" style={btn} disabled={busy || token.trim().length < 20} onClick={checkToken}>{busy && !teams ? 'Checking…' : 'Check token'}</button>
      </div>
      {teams ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <select aria-label="Deploy to" value={teamId} onChange={e => setTeamId(e.target.value)} style={{ ...field, flex: '1 1 260px' }} disabled={busy}>
            <option value="">My personal account</option>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name} (team)</option>)}
          </select>
          <button type="button" style={btn} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      ) : null}
      {message ? <p role="status" style={{ ...note, color: message.ok ? 'var(--app-ok)' : 'var(--app-bad)' }}>{message.text}</p> : null}
    </div>
  );
}
