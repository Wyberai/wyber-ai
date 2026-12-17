'use client';
import { useState } from 'react';

// Puts the web version of a phone app online, at its own address. The store version is still built with Expo (below).
export function PhoneWebPublish({ projectId }: { projectId: string }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const send = async (confirmExtraSite: boolean) => {
    const res = await fetch('/api/publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(confirmExtraSite ? { projectId, confirmExtraSite } : { projectId }) });
    return { res, data: await res.json().catch(() => ({})) as { publishedUrl?: string; url?: string; error?: string; message?: string; needsConfirmation?: boolean; credits?: number } };
  };

  const publish = async () => {
    setBusy(true); setMessage('');
    try {
      let { res, data } = await send(false);
      // Past the plan's live-site limit the server asks first and names the price. Only a yes publishes (and charges).
      if (res.status === 402 && data.error === 'live_site_limit' && data.needsConfirmation && window.confirm(`${data.message}\n\nPut this app online for ${data.credits} credits?`)) ({ res, data } = await send(true));
      const live = data.publishedUrl || data.url;
      if (res.ok && live) { setUrl(live); setMessage('Online. Anyone with this address can open it.'); }
      else setMessage(data.message || data.error || 'It could not be published.');
    } catch { setMessage('Could not reach the server.'); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ border: '1px solid var(--ide-border)', borderRadius: 10, padding: '11px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ide-text)' }}>Web version</div>
      <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.55 }}>Open your app in any browser from its own address. Phone-only features such as the camera and notifications do nothing there.</div>
      {url && <a href={url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--app-accent)', wordBreak: 'break-all' }}>{url}</a>}
      {message && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{message}</div>}
      <button type="button" disabled={busy || !projectId} onClick={publish} style={{ alignSelf: 'flex-start', padding: '7px 12px', borderRadius: 7, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 12, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{busy ? 'Publishing…' : url ? 'Update web version' : 'Publish web version'}</button>
    </div>
  );
}
