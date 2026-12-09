'use client';
import { useEffect, useState } from 'react';

// "Deploy to my Vercel account": the project goes straight into the person's own Vercel account with the token they saved in Settings.
// Hidden while the own-keys feature is off (/api/hosting answers 404). With no token saved it points at Settings instead.

export function OwnVercelDeploy({ projectId }: { projectId?: string }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; url?: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch('/api/hosting').then(async r => { if (live && r.ok) setSaved(!!(await r.json()).hosts?.find((h: { id: string; saved: boolean }) => h.id === 'vercel')?.saved); }).catch(() => {});
    return () => { live = false; };
  }, []);

  if (!projectId || saved === null) return null;

  const deploy = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await fetch('/api/hosting/deploy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.url) setResult({ ok: true, text: j.message ?? 'Deployment started in your Vercel account.', url: j.url });
      else setResult({ ok: false, text: j.message || j.error || 'The deploy did not start.' });
    } catch { setResult({ ok: false, text: 'Network error. Nothing was deployed.' }); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="own-vercel-deploy">
      {saved ? (
        <button type="button" onClick={deploy} disabled={busy} className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 12 }}>
          {busy ? '⟳ Deploying to your Vercel…' : '▲ Deploy to my Vercel account'}
        </button>
      ) : (
        <a href="/settings" className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 12, textDecoration: 'none' }}>Add a Vercel token to deploy to your own account</a>
      )}
      {result ? (
        <p role="status" style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: result.ok ? 'var(--green)' : 'var(--red)' }}>
          {result.text}{' '}
          {result.url ? <a href={result.url} target="_blank" rel="noreferrer" style={{ color: 'var(--text-primary)' }}>{result.url.replace('https://', '')} ↗</a> : null}
        </p>
      ) : null}
    </div>
  );
}
