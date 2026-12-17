'use client';
import { useCallback, useEffect, useState } from 'react';

// Connect and deploy to the person's own Vercel or Netlify account, all inside the GitHub panel: a button opens a short form (where to make
// the token, a box to paste it), the server checks it with the host and says whose account it is, and then the Deploy button appears.
// The token is never shown again: only its last four characters. Hidden while the own-keys feature (or, for Netlify, Netlify) is off.

type HostId = 'vercel' | 'netlify';
interface Host { id: HostId; label: string; tokenUrl: string; where: string; saved: boolean; hint: string | null }

const COPY: Record<HostId, { icon: string; deploy: string; busy: string; deployUrl: string; sent: string; connect: string }> = {
  vercel: { icon: '▲', deploy: 'Deploy to my Vercel account', busy: 'Deploying to your Vercel…', deployUrl: '/api/hosting/deploy', sent: 'Deployment started in your Vercel account.', connect: 'Connect Vercel' },
  netlify: { icon: '◆', deploy: 'Send to my Netlify account', busy: 'Sending to your Netlify…', deployUrl: '/api/hosting/netlify/deploy', sent: 'Sent to your Netlify.', connect: 'Connect Netlify' },
};

const btn = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', padding: '8px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as const;
const outline = { ...btn, background: 'transparent', color: 'var(--accent, var(--app-accent))', border: '1px solid var(--accent, var(--app-accent))' } as const;
const field = { width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: 7, border: '1px solid var(--border, rgba(150,190,235,.25))', background: 'var(--bg-base, var(--app-bg))', color: 'var(--text-primary, var(--app-text))', fontSize: 12.5, fontFamily: 'monospace' } as const;

export function HostConnect({ host, projectId }: { host: HostId; projectId?: string }) {
  const c = COPY[host];
  const [info, setInfo] = useState<Host | null>(null);
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState('');
  const [team, setTeam] = useState('');
  const [busy, setBusy] = useState<'save' | 'deploy' | 'remove' | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; url?: string } | null>(null);

  const load = useCallback(() => {
    fetch('/api/hosting').then(async r => { if (r.ok) setInfo(((await r.json()).hosts ?? []).find((h: Host) => h.id === host) ?? null); }).catch(() => {});
  }, [host]);
  useEffect(() => { load(); }, [load]);

  if (!projectId || !info) return null;

  const connect = async () => {
    setBusy('save'); setMsg(null);
    try {
      const r = await fetch('/api/hosting', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ host, token: token.trim(), teamId: team.trim() }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.saved) { setName(j.username ?? null); setToken(''); setTeam(''); setOpen(false); setMsg({ ok: true, text: `Connected${j.username ? ` as ${j.username}` : ''}. You can deploy now.` }); load(); }
      else setMsg({ ok: false, text: j.error || `${info.label} did not accept that. Nothing was saved.` });
    } catch { setMsg({ ok: false, text: 'Network error. Nothing was saved.' }); }
    finally { setBusy(null); }
  };
  const disconnect = async () => {
    setBusy('remove'); setMsg(null);
    const r = await fetch(`/api/hosting?host=${host}`, { method: 'DELETE' }).catch(() => null);
    setBusy(null); setName(null);
    setMsg(r?.ok ? { ok: true, text: `Disconnected. Your token was removed from WyberAi. You can also delete it on ${info.label}.` } : { ok: false, text: 'Could not remove the token. Try again.' });
    load();
  };
  const deploy = async () => {
    setBusy('deploy'); setMsg(null);
    try {
      const r = await fetch(c.deployUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) });
      const j = await r.json().catch(() => ({}));
      setMsg(r.ok && j.url ? { ok: true, text: j.message ?? c.sent, url: j.url } : { ok: false, text: j.message || j.error || 'The deploy did not start.' });
    } catch { setMsg({ ok: false, text: 'Network error. Nothing was deployed.' }); }
    finally { setBusy(null); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-testid={`own-${host}-deploy`}>
      {info.saved ? (
        <>
          <button type="button" onClick={deploy} disabled={busy !== null} className="btn btn-ghost" style={{ ...btn, border: '1px solid var(--border, rgba(150,190,235,.25))', color: 'var(--text-primary, var(--app-text))', background: 'transparent' }}>
            {busy === 'deploy' ? `⟳ ${c.busy}` : `${c.icon} ${c.deploy}`}
          </button>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--app-text-3))', display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ flex: 1 }}>Connected{name ? ` as ${name}` : ''} · token {info.hint ?? '…'}</span>
            <button type="button" onClick={disconnect} disabled={busy !== null} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--text-muted, var(--app-text-3))', textDecoration: 'underline', cursor: 'pointer', fontSize: 11.5 }}>{busy === 'remove' ? 'Removing…' : 'Disconnect'}</button>
          </div>
        </>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)} style={outline}>{c.icon} {c.connect}</button>
      ) : (
        <form onSubmit={e => { e.preventDefault(); void connect(); }} aria-label={c.connect} style={{ border: '1px solid var(--border, rgba(150,190,235,.25))', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <b style={{ fontSize: 13 }}>{c.connect}</b>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.6, color: 'var(--text-secondary, var(--app-text-2))' }}>
            <li><a href={info.tokenUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--accent, var(--app-accent))' }}>Open {info.label}&apos;s token page ↗</a> and make a new token. {info.where}</li>
            <li>Paste it below. WyberAi checks it with {info.label} and keeps it encrypted; it is never shown again.</li>
          </ol>
          <input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder={`Paste your ${info.label} token`} aria-label={`${info.label} token`} autoComplete="off" spellCheck={false} style={field} />
          {host === 'vercel' && <input value={team} onChange={e => setTeam(e.target.value)} placeholder="Team id (only if you deploy to a team, starts with team_)" aria-label="Vercel team id" autoComplete="off" spellCheck={false} style={field} />}
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="submit" disabled={busy !== null || token.trim().length < 20} style={{ ...btn, background: 'var(--accent, var(--app-accent))', color: 'var(--app-on-solid)', border: 'none', opacity: token.trim().length < 20 ? 0.6 : 1 }}>{busy === 'save' ? 'Checking…' : 'Check and connect'}</button>
            <button type="button" onClick={() => { setOpen(false); setToken(''); setTeam(''); setMsg(null); }} style={{ ...btn, width: 'auto', background: 'transparent', color: 'var(--text-secondary, var(--app-text-2))', border: '1px solid var(--border, rgba(150,190,235,.25))' }}>Cancel</button>
          </div>
        </form>
      )}
      {msg ? (
        <p role="status" style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: msg.ok ? 'var(--green, var(--app-ok))' : 'var(--red, var(--app-bad))' }}>
          {msg.text}{' '}
          {msg.url ? <a href={msg.url} target="_blank" rel="noreferrer" style={{ color: 'var(--text-primary, var(--app-text))' }}>{msg.url.replace('https://', '')} ↗</a> : null}
        </p>
      ) : null}
    </div>
  );
}

/** The "host it on your own account" block: one heading and one sentence, then Vercel and Netlify. Each hides itself while it is switched off. */
export function HostingSection({ projectId }: { projectId?: string }) {
  if (!projectId) return null;
  return (
    <section aria-label="Host it on your own account" data-testid="hosting-section" style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--border, rgba(150,190,235,.18))', paddingTop: 12 }}>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary, var(--app-text))' }}>Host it on your own account</div>
        <p style={{ margin: '3px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--text-muted, var(--app-text-3))' }}>Put the live site in your own Vercel or Netlify account. Connect once with a token you can remove any time. WyberAi does not host it and nothing is charged.</p>
      </div>
      <HostConnect host="vercel" projectId={projectId} />
      <HostConnect host="netlify" projectId={projectId} />
    </section>
  );
}
