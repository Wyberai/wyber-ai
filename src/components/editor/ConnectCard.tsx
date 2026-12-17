'use client';
import { useCallback, useEffect, useState } from 'react';

type Row = { id: string; name: string; does: string; ask: { label: string; placeholder: string } | null; signedIn: boolean; on: boolean; value: string };

// Press Sign in, sign in at the service, switch it on. The sign-in is held and renewed on the server; no key is copied.
export function ConnectCard({ projectId, id, onBack }: { projectId: string; id: string; onBack: () => void }) {
  const [row, setRow] = useState<Row | null>(null);
  const [published, setPublished] = useState(false);
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/project-forms?projectId=${encodeURIComponent(projectId)}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) { setMessage(data?.error ?? 'Could not reach the server.'); return; }
    const found = (data.destinations as Row[]).find(d => d.id === id) ?? null;
    setRow(found); setPublished(!!data.published); setValue(v => v || found?.value || '');
  }, [projectId, id]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const done = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'composio_oauth_result') return;
      setMessage(e.data.success ? '' : 'The sign-in did not finish. Try again.');
      void load();
    };
    window.addEventListener('message', done);
    return () => window.removeEventListener('message', done);
  }, [load]);

  const signIn = async () => {
    // The window is opened on the press itself, so the browser does not block it.
    const popup = window.open('', 'wyber-connect', 'width=520,height=700');
    setBusy(true); setMessage('');
    const res = await fetch(`/api/composio/connect?toolkit=${encodeURIComponent(id)}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (popup && data?.redirectUrl) popup.location.href = data.redirectUrl;
    else { popup?.close(); setMessage(data?.redirectUrl ? 'Allow pop-ups for this site, then press Sign in again.' : 'Could not start the sign-in. Try again.'); }
    setBusy(false);
  };

  const save = async (on: boolean) => {
    setBusy(true); setMessage('');
    const res = await fetch('/api/project-forms', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, destination: id, on, value }) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) setMessage(data?.error ?? 'Could not save that.');
    else {
      setMessage(!on ? 'Switched off. Publish again to remove it from your live app.' : data.published ? 'On. Publish again so your live app starts sending.' : 'On. It starts when you publish.');
      await load();
    }
    setBusy(false);
  };

  const small = { margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--ide-text3)' } as const;
  const primary = { alignSelf: 'flex-start', padding: '7px 13px', borderRadius: 7, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6 }}>
      <button type="button" onClick={onBack} style={{ ...small, alignSelf: 'flex-start', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>← All plugins</button>
      {!row && !message && <p style={small}>Checking…</p>}
      {row && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ide-text)' }}>{row.name}{row.on ? ' · on' : row.signedIn ? ' · signed in' : ''}</div>
          <p style={small}>{row.does}, from any form on your published app. Sign-in and card forms are never sent.</p>
          {!row.signedIn && <button type="button" disabled={busy} onClick={signIn} style={primary}>Sign in to {row.name}</button>}
          {row.signedIn && row.ask && (
            <label style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{row.ask.label}
              <input value={value} onChange={e => setValue(e.target.value)} placeholder={row.ask.placeholder}
                style={{ width: '100%', marginTop: 4, padding: '7px 9px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text)', fontSize: 12.5, fontFamily: 'inherit' }} />
            </label>
          )}
          {row.signedIn && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" disabled={busy} onClick={() => save(true)} style={primary}>{row.on ? 'Save' : 'Send form entries here'}</button>
              {row.on && <button type="button" disabled={busy} onClick={() => save(false)} style={{ ...primary, background: 'transparent', color: 'var(--ide-text2)', border: '1px solid var(--ide-border)' }}>Switch off</button>}
              <button type="button" disabled={busy} onClick={signIn} style={{ ...primary, background: 'transparent', color: 'var(--ide-text3)' }}>Sign in again</button>
            </div>
          )}
          {!published && row.on && <p style={small}>Publish your app to start receiving entries.</p>}
        </>
      )}
      {message && <p role="status" style={{ ...small, color: 'var(--ide-text2)' }}>{message}</p>}
    </div>
  );
}
