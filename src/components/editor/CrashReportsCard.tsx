'use client';
import { useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { hasCrashReports } from '@/lib/crash-reports';
import type { FileNode } from '@/store/editor';

// One touch, for phone apps: adds the small reporting file to the project. Free. Errors then arrive as email alerts and in the editor.
export function CrashReportsCard({ projectId, mobile = false }: { projectId: string; mobile?: boolean }) {
  const files = useEditorStore(s => s.files);
  const type = useEditorStore(s => s.project?.project_type);
  const setFiles = useEditorStore(s => s.setFiles);
  const pushCheckpoint = useEditorStore(s => s.pushCheckpoint);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!mobile && type !== 'mobile') return null;
  const on = hasCrashReports(files as Record<string, { content?: string }>);

  const turnOn = async () => {
    setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/crash-reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage(data.error || 'That did not work.'); return; }
      pushCheckpoint('Before crash reports');
      const next: Record<string, FileNode> = { ...files };
      for (const [path, content] of Object.entries(data.files as Record<string, string>)) next[path] = { path, content, language: 'typescript' } as FileNode;
      setFiles(next);
      setMessage('On. Build the app again so the phones get it.');
    } catch { setMessage('Could not reach the server.'); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ border: '1px solid var(--ide-border)', borderRadius: 10, padding: '11px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ide-text)' }}>Crash reports and usage {on ? '· on' : ''}</div>
      <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.55 }}>When your app hits an error on someone&apos;s phone, you get an email and a Fix it button here. App openings are counted under Get customers, then Visitors. No other account needed. Crashes inside the phone&apos;s own native code cannot be caught this way.</div>
      {message && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{message}</div>}
      {!on && <button type="button" disabled={busy} onClick={turnOn} style={{ alignSelf: 'flex-start', padding: '7px 12px', borderRadius: 7, border: 'none', background: '#0EA5E9', color: '#03111c', fontSize: 12, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{busy ? 'Adding…' : 'Turn on crash reports'}</button>}
    </div>
  );
}
