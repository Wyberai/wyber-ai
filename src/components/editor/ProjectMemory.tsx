'use client';
import { useState } from 'react';

const small = { fontSize: 12 } as const;

/** What WyberAi remembers about this project. It can be corrected or emptied. */
export function ProjectMemory({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  const [forgetting, setForgetting] = useState(false);
  const [busy, setBusy] = useState(false);

  // Read each time it is opened: a build may have added to it since.
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true); setSaved(null); setForgetting(false); setStatus('Reading…');
    const res = await fetch(`/api/projects/memory?projectId=${encodeURIComponent(projectId)}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data?.available) { setSaved(data.memory); setDraft(data.memory); setStatus(''); }
    else setStatus(res?.ok ? 'Project memory is not set up here yet.' : 'It could not be read. Try again.');
  };

  const save = async (memory: string) => {
    setBusy(true); setStatus('Saving…');
    const res = await fetch('/api/projects/memory', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, memory }) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok) { setSaved(data.memory); setDraft(data.memory); setForgetting(false); setStatus(data.memory ? 'Saved' : 'Forgotten'); }
    else setStatus(data?.error ?? 'Could not save it. Try again.');
    setBusy(false);
  };

  return (
    <div style={{ flexShrink: 0, maxHeight: '60%', overflowY: 'auto', borderTop: '1px solid var(--ide-border)', padding: '10px 14px' }}>
      <button type="button" aria-expanded={open} onClick={toggle}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ide-text)', ...small, fontWeight: 700, textAlign: 'left' }}>
        <span>What WyberAi remembers</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8, ...small, color: 'var(--ide-text2)' }}>
          {saved !== null && (
            <>
              <span style={{ lineHeight: 1.5 }}>A short summary of this project, sent with each build and updated after changes. Correct it or remove lines. Your chat is kept separately: older requests of yours that look related can also be sent.</span>
              <textarea aria-label="What WyberAi remembers about this project" value={draft} maxLength={2000} rows={7} onChange={e => { setDraft(e.target.value); setStatus(''); }}
                placeholder="Nothing is remembered yet. It fills in after a build."
                style={{ width: '100%', resize: 'vertical', background: 'var(--bg-elevated)', border: '1px solid var(--ide-border)', borderRadius: 8, padding: 10, color: 'var(--ide-text)', ...small, lineHeight: 1.6 }} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" disabled={busy || draft === saved} onClick={() => save(draft)} style={small}>Save memory</button>
                {!forgetting && <button type="button" className="btn btn-ghost" disabled={busy || !saved} onClick={() => setForgetting(true)} style={small}>Forget all of it</button>}
                {forgetting && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => save('')} style={{ ...small, color: 'var(--app-bad)' }}>Yes, forget it</button>}
                {forgetting && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setForgetting(false)} style={small}>Cancel</button>}
              </div>
            </>
          )}
          {status && <span role="status">{status}</span>}
        </div>
      )}
    </div>
  );
}
