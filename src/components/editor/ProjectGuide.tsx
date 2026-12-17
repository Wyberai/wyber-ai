'use client';
import { useState } from 'react';

type Files = Record<string, string>;
const FIRST = 'MENTAL-MODEL.md';

/** The project's own documents: a plain-words guide first, then all of them. */
export function ProjectGuide({ projectId }: { projectId: string }) {
  const [files, setFiles] = useState<Files | null>(null);
  const [name, setName] = useState(FIRST);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Read again each time it is opened, so it matches the project as it is now.
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true); setBusy(true); setError('');
    const res = await fetch(`/api/projects/guide?projectId=${encodeURIComponent(projectId)}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data?.files) setFiles(data.files);
    else setError(data?.error === 'Unauthorized' ? 'Please sign in again.' : 'The project guide could not be made. Try again.');
    setBusy(false);
  };

  return (
    <div style={{ flexShrink: 0, maxHeight: '70%', overflowY: 'auto', borderTop: '1px solid var(--ide-border)', padding: '10px 14px' }}>
      <button type="button" aria-expanded={open} onClick={toggle}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ide-text)', fontSize: 12, fontWeight: 700, textAlign: 'left' }}>
        <span>Project guide</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--ide-text2)' }}>
          {busy && <span role="status">Writing it from your project…</span>}
          {error && <span role="alert">{error}</span>}
          {files && !busy && (
            <>
              <select aria-label="Project file" value={name} onChange={e => setName(e.target.value)}
                style={{ width: '100%', padding: '7px 9px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'var(--bg-elevated)', color: 'var(--ide-text)', fontSize: 12 }}>
                <option value={FIRST}>Your app in plain words</option>
                {Object.keys(files).filter(n => n !== FIRST).map(n => <option key={n} value={n}>{n}</option>)}
              </select>
              <pre tabIndex={0} style={{ margin: 0, maxHeight: 320, overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: 'var(--bg-elevated)', borderRadius: 6, padding: 10, color: 'var(--ide-text)', lineHeight: 1.55, fontSize: 12 }}>{files[name] ?? ''}</pre>
              <span>All {Object.keys(files).length} files come with your downloads and GitHub pushes, in docs/wyber. They are never part of the published app.</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
