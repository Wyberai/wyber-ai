'use client';
import { useEffect, useState } from 'react';

// "Send to my Netlify": the project's page goes into the person's own Netlify account with the token they saved in Settings.
// Hidden until Netlify is switched on (/api/hosting then lists it).

export function OwnNetlifyDeploy({ projectId }: { projectId?: string }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; url?: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch('/api/hosting').then(async r => {
      if (!live || !r.ok) return;
      const h = ((await r.json()).hosts ?? []).find((x: { id: string; saved: boolean }) => x.id === 'netlify');
      if (h) setSaved(!!h.saved);
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  if (!projectId || saved === null) return null;

  const deploy = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await fetch('/api/hosting/netlify/deploy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.url) setResult({ ok: true, text: j.message ?? 'Sent to your Netlify.', url: j.url });
      else setResult({ ok: false, text: j.message || j.error || 'The deploy did not start.' });
    } catch { setResult({ ok: false, text: 'Network error. Nothing was deployed.' }); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="own-netlify-deploy">
      {saved ? (
        <button type="button" onClick={deploy} disabled={busy} className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 12 }}>
          {busy ? '⟳ Sending to your Netlify…' : '◆ Send to my Netlify account'}
        </button>
      ) : (
        <a href="/settings" className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 12, textDecoration: 'none' }}>Add a Netlify token to deploy to your own account</a>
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
