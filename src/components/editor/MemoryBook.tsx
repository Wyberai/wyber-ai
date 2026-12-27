'use client';
import { useState } from 'react';

type Item = { id: string; kind: string; content: string };
type Book = { enabled: boolean; you: Item[]; project: Item[] };

const small = { fontSize: 12 } as const;
const field = { flex: 1, minWidth: 0, background: 'var(--bg-elevated)', border: '1px solid var(--ide-border)', borderRadius: 8, padding: '6px 8px', color: 'var(--ide-text)', ...small } as const;

/** Everything remembered about the person and this project, open to correction. */
export function MemoryBook({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [book, setBook] = useState<Book | null>(null);
  const [status, setStatus] = useState('');
  const [fresh, setFresh] = useState({ person: '', project: '' });
  const [sure, setSure] = useState('');

  const call = async (body?: Record<string, unknown>) => {
    const res = await fetch(body ? '/api/memory' : `/api/memory?projectId=${encodeURIComponent(projectId)}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) } : undefined).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data?.available) { setBook(data); setStatus(''); return true; }
    setStatus(res?.ok ? 'Memory is not set up here yet.' : (data?.error ?? 'That did not work. Try again.'));
    return false;
  };

  const toggle = () => {
    if (open) { setOpen(false); return; }
    setOpen(true); setBook(null); setSure(''); setStatus('Reading…'); void call();
  };

  const section = (about: 'person' | 'project', title: string, items: Item[]) => (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <h4 style={{ margin: 0, color: 'var(--ide-text)', ...small }}>{title} ({items.length})</h4>
      {!items.length && <span>Nothing yet. It fills in as you chat and build.</span>}
      {items.map(i => (
        <div key={i.id} style={{ display: 'flex', gap: 6 }}>
          <textarea aria-label={`Remembered: ${i.content}`} defaultValue={i.content} maxLength={500} rows={2} style={{ ...field, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }}
            onBlur={e => { const next = e.target.value.trim(); if (next && next !== i.content) void call({ action: 'edit', id: i.id, content: next }); }} />
          <button type="button" className="btn btn-ghost" aria-label={`Forget: ${i.content}`} onClick={() => call({ action: 'remove', id: i.id })} style={small}>✕</button>
        </div>
      ))}
      <form style={{ display: 'flex', gap: 6 }} onSubmit={async e => { e.preventDefault(); if (fresh[about].trim() && await call({ action: 'add', about, content: fresh[about] })) setFresh(f => ({ ...f, [about]: '' })); }}>
        <input aria-label={`Add to ${title}`} value={fresh[about]} maxLength={500} placeholder="Add something to remember" onChange={e => setFresh(f => ({ ...f, [about]: e.target.value }))} style={field} />
        <button type="submit" className="btn btn-ghost" disabled={!fresh[about].trim()} style={small}>Add</button>
      </form>
      {items.length > 0 && (sure === about
        ? <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={() => { setSure(''); void call({ action: 'clear', about }); }} style={{ ...small, color: 'var(--app-bad)' }}>Yes, forget all of it</button>
            <button type="button" className="btn btn-ghost" onClick={() => setSure('')} style={small}>Cancel</button>
          </div>
        : <button type="button" className="btn btn-ghost" onClick={() => setSure(about)} style={{ ...small, alignSelf: 'flex-start' }}>Forget all {about === 'person' ? 'about me' : 'about this project'}</button>)}
    </section>
  );

  return (
    <div style={{ flexShrink: 0, maxHeight: '60%', overflowY: 'auto', borderTop: '1px solid var(--ide-border)', padding: '10px 14px' }}>
      <button type="button" aria-expanded={open} onClick={toggle}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ide-text)', ...small, fontWeight: 700, textAlign: 'left' }}>
        <span>Memory</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 12, ...small, color: 'var(--ide-text2)' }}>
          {book && (
            <>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={book.enabled} onChange={e => call({ action: 'enable', enabled: e.target.checked })} />
                Remember what I say, and use it in my projects
              </label>
              {section('person', 'About you', book.you)}
              {section('project', 'About this project', book.project)}
            </>
          )}
          {status && <span role="status">{status}</span>}
        </div>
      )}
    </div>
  );
}
