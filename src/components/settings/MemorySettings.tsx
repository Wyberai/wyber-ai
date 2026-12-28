'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Item = { id: string; content: string };
type Book = { enabled: boolean; you: Item[]; project: Item[] };
type Project = { id: string; name: string | null };

const card = { background: 'var(--app-surface)', border: '1px solid var(--app-line)', borderRadius: 14, padding: 20, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 10 } as const;
const field = { flex: 1, minWidth: 0, background: 'var(--app-bg)', border: '1px solid var(--app-line)', borderRadius: 8, padding: '8px 10px', color: 'var(--app-text)', fontSize: 13, fontFamily: 'inherit', lineHeight: 1.5 } as const;
const note = { fontSize: 12, color: 'var(--app-text-3)', margin: 0 } as const;

/** One list of memory: the person's own (no project) or one project's. */
function Facts({ projectId, onBook }: { projectId: string; onBook?: (book: Book) => void }) {
  const [book, setBook] = useState<Book | null>(null);
  const [status, setStatus] = useState('Reading…');
  const [fresh, setFresh] = useState('');
  const [sure, setSure] = useState(false);
  const about = projectId ? 'project' : 'person';

  const call = async (body?: Record<string, unknown>) => {
    const res = await fetch(body ? '/api/memory' : `/api/memory?projectId=${encodeURIComponent(projectId)}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) } : undefined).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data?.available) { setBook(data); onBook?.(data); setStatus(''); return true; }
    setStatus(res?.ok ? 'Memory is not set up here yet.' : (data?.error ?? 'That did not work. Try again.'));
    return false;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const start = setTimeout(() => void call(), 0); return () => clearTimeout(start); }, [projectId]);

  const items = book ? (projectId ? book.project : book.you) : [];
  return (
    <>
      {book && !items.length && <p style={note}>Nothing written yet.</p>}
      {items.map(i => (
        <div key={i.id} style={{ display: 'flex', gap: 8 }}>
          <textarea aria-label={`Remembered: ${i.content}`} defaultValue={i.content} maxLength={500} rows={2} style={{ ...field, resize: 'vertical' }}
            onBlur={e => { const next = e.target.value.trim(); if (next && next !== i.content) void call({ action: 'edit', id: i.id, content: next }); }} />
          <button type="button" className="btn btn-ghost" aria-label={`Forget: ${i.content}`} onClick={() => call({ action: 'remove', id: i.id })}>✕</button>
        </div>
      ))}
      {book && (
        <form style={{ display: 'flex', gap: 8 }} onSubmit={async e => { e.preventDefault(); if (fresh.trim() && await call({ action: 'add', about, content: fresh })) setFresh(''); }}>
          <input aria-label="Add something to remember" value={fresh} maxLength={500} placeholder={projectId ? 'For example: invoices are sent on the 1st' : 'For example: I sell water cans, and write to me in Hindi'} onChange={e => setFresh(e.target.value)} style={field} />
          <button type="submit" className="btn btn-primary" disabled={!fresh.trim()}>Add</button>
        </form>
      )}
      {items.length > 0 && (sure
        ? <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" style={{ color: 'var(--app-bad)' }} onClick={() => { setSure(false); void call({ action: 'clear', about }); }}>Yes, forget all of it</button>
            <button type="button" className="btn btn-ghost" onClick={() => setSure(false)}>Cancel</button>
          </div>
        : <button type="button" className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setSure(true)}>Forget all of this</button>)}
      {status && <p role="status" style={note}>{status}</p>}
    </>
  );
}

/** Settings → Memory: the person's profile, then each of their projects. */
export function MemorySettings() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [open, setOpen] = useState('');
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    void (async () => {
      const db = createClient();
      const { data: { user } } = await db.auth.getUser();
      if (!user) return;
      const { data } = await db.from('projects').select('id, name').eq('user_id', user.id).order('updated_at', { ascending: false }).limit(500);
      setProjects(data ?? []);
    })();
  }, []);

  const toggle = async (next: boolean) => {
    const res = await fetch('/api/memory', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'enable', enabled: next }) }).catch(() => null);
    if (res?.ok) setEnabled(next);
  };

  return (
    <>
      {enabled !== null && (
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, marginBottom: 16 }}>
          <input type="checkbox" checked={enabled} onChange={e => toggle(e.target.checked)} />
          Use my memory when I build and chat
        </label>
      )}
      <section style={card}>
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Your profile</h2>
        <p style={note}>Used in all your projects.</p>
        <Facts projectId="" onBook={b => setEnabled(b.enabled)} />
      </section>
      <section style={card}>
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Your projects</h2>
        <p style={note}>Used only in that project.</p>
        {projects && !projects.length && <p style={note}>You have no projects yet.</p>}
        {(projects ?? []).map(p => (
          <div key={p.id} style={{ borderTop: '1px solid var(--app-line)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button type="button" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? '' : p.id)}
              style={{ display: 'flex', justifyContent: 'space-between', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--app-text)', fontSize: 13, fontWeight: 600, textAlign: 'left' }}>
              <span>{p.name || 'Untitled project'}</span><span aria-hidden="true">{open === p.id ? '▾' : '▸'}</span>
            </button>
            {open === p.id && <Facts projectId={p.id} />}
          </div>
        ))}
      </section>
    </>
  );
}
