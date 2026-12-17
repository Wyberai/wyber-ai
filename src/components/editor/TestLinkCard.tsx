'use client';
import { useEffect, useState } from 'react';

// A private test copy of the app as it is now, while the published one stays as it was. Free. Anyone with the address can open it until it is taken down.
export function TestLinkCard({ projectId }: { projectId: string }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let stale = false;
    fetch('/api/test-link?projectId=' + encodeURIComponent(projectId))
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (!stale && data?.url) setUrl(data.url); })
      .catch(() => {});
    return () => { stale = true; };
  }, [projectId]);

  const call = async (method: 'POST' | 'DELETE') => {
    setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/test-link', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage(data.error || 'That did not work.'); return; }
      setUrl(method === 'POST' ? data.url : '');
      setMessage(method === 'POST' ? 'Ready. Your published app has not changed.' : 'Taken down.');
    } catch { setMessage('Could not reach the server.'); }
    finally { setBusy(false); }
  };

  const button = { padding: '7px 12px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text)', fontSize: 12, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit' } as const;
  return (
    <div style={{ border: '1px solid var(--ide-border)', borderRadius: 10, padding: '11px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ide-text)' }}>Private test copy</div>
      <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.55 }}>Try your changes at a private address before publishing. It uses the same database and payment settings as the real app, so use test records.</div>
      {url && <a href={url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--app-accent)', wordBreak: 'break-all' }}>{url}</a>}
      {message && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{message}</div>}
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" disabled={busy} onClick={() => call('POST')} style={button}>{busy ? 'Working…' : url ? 'Update the copy' : 'Make test link'}</button>
        <button type="button" disabled={busy} onClick={() => call('DELETE')} style={button}>Take it down</button>
      </div>
    </div>
  );
}
