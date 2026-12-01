'use client';
import { useEffect, useState } from 'react';

/** Shown in History when a published project has an earlier published version. */
export function PreviousPublish({ projectId }: { projectId: string }) {
  const [available, setAvailable] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!projectId) return;
    fetch(`/api/publish/previous?projectId=${projectId}`).then(r => (r.ok ? r.json() : { available: false })).then(d => setAvailable(!!d.available)).catch(() => {});
  }, [projectId]);

  if (!available) return null;

  const restore = async () => {
    setBusy(true); setMessage('');
    const res = await fetch('/api/publish/previous', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) }).catch(() => null);
    setMessage(res?.ok ? 'The previous version is live. Use this again to switch back.' : (await res?.json().catch(() => null))?.error ?? 'Could not restore the previous version');
    setBusy(false); setConfirming(false);
  };

  return (
    <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--ide-border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Something wrong with your last publish?</div>
      {confirming ? (
        <>
          <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>This changes your live page now. Your project’s code and database stay as they are.</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-primary" onClick={restore} disabled={busy} style={{ fontSize: 12 }}>{busy ? 'Restoring…' : 'Yes, go back'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)} disabled={busy} style={{ fontSize: 12 }}>Cancel</button>
          </div>
        </>
      ) : (
        <button type="button" className="btn btn-ghost" onClick={() => setConfirming(true)} style={{ fontSize: 12, justifyContent: 'center' }}>Go back to the previous published version</button>
      )}
      {message && <div role="status" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{message}</div>}
    </div>
  );
}
