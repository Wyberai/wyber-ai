'use client';
import { useState } from 'react';
import type { Note } from '@/lib/memory/learn';
import { useViewMode } from '@/lib/view-mode';

const small = { fontSize: 12 } as const;

const SOURCES = {
  mine: { url: '/api/user-rules/learn', max: 10, button: 'Suggest rules from my projects', pick: 'Pick up to 10 projects to look at. Only how they are put together is read: no text, data or keys are copied.', none: 'You have no projects yet.' },
  github: { url: '/api/user-rules/learn/github', max: 5, button: 'Suggest rules from my GitHub', pick: 'Pick up to 5 repositories. Only the names of their files and their package list are read.', none: 'No repositories were found.' },
} as const;
type Source = keyof typeof SOURCES;

async function ask<T>(url: string, init?: RequestInit): Promise<{ data: T | null; error: string }> {
  const res = await fetch(url, init).catch(() => null);
  const data = await res?.json().catch(() => null);
  return res?.ok ? { data, error: '' } : { data: null, error: data?.error ?? 'Something went wrong. Try again.' };
}

/** Suggests rules from projects the person picks. What they tick goes into the box above, for them to check and save. */
export function LearnFromProjects({ onAdd }: { onAdd: (rules: string[]) => void }) {
  const { developer } = useViewMode();
  const [source, setSource] = useState<Source>('mine');
  const from = SOURCES[source];
  const [projects, setProjects] = useState<{ id: string; name: string }[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const toggle = (set: Set<string>, value: string) => { const next = new Set(set); if (!next.delete(value)) next.add(value); return next; };
  const start = async (next: Source) => {
    setBusy(true); setMessage(''); setSource(next);
    const { data, error } = await ask<{ projects?: { id: string; name: string }[]; repos?: { id: string; name: string }[]; connected?: boolean }>(SOURCES[next].url);
    if (!data) setMessage(error);
    else if (data.connected === false) setMessage('Connect GitHub first, in the GitHub panel.');
    else { setProjects(data.projects ?? data.repos ?? []); setChosen(new Set()); setNotes(null); }
    setBusy(false);
  };
  const study = async () => {
    setBusy(true); setMessage(''); setNotes(null);
    const body = source === 'github' ? { repos: [...chosen] } : { projectIds: [...chosen] };
    const { data, error } = await ask<{ notes: Note[]; unread?: string[] }>(from.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (data) {
      const shown = developer ? data.notes : data.notes.filter(n => !n.code);
      setNotes(shown); setTicked(new Set());
      if (data.unread?.length) setMessage('Could not read: ' + data.unread.join(', '));
      else if (!shown.length) setMessage('Nothing clear enough to suggest was found.');
    } else setMessage(error);
    setBusy(false);
  };

  if (!projects) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button type="button" className="btn btn-ghost" onClick={() => start('mine')} disabled={busy} style={small}>{busy && source === 'mine' ? 'Working…' : SOURCES.mine.button}</button>
        {developer && <button type="button" className="btn btn-ghost" onClick={() => start('github')} disabled={busy} style={small}>{busy && source === 'github' ? 'Working…' : SOURCES.github.button}</button>}
        {message && <span role="alert" style={{ ...small, color: 'var(--ide-text3)' }}>{message}</span>}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid var(--ide-border)', borderRadius: 8, padding: 8, ...small, color: 'var(--ide-text2)' }}>
      <span>{from.pick} Pick only work you have the right to reuse.</span>
      <div style={{ maxHeight: 220, overflowY: 'auto' }}>
        {projects.length === 0 && <span>{from.none}</span>}
        {projects.map(p => (
          <label key={p.id} style={{ display: 'flex', gap: 6, padding: '2px 0' }}>
            <input type="checkbox" checked={chosen.has(p.id)} disabled={!chosen.has(p.id) && chosen.size >= from.max} onChange={() => { setChosen(toggle(chosen, p.id)); setNotes(null); }} />
            <span style={{ wordBreak: 'break-word' }}>{p.name}</span>
          </label>
        ))}
      </div>
      <button type="button" className="btn btn-ghost" onClick={study} disabled={busy || !chosen.size} style={small}>{busy ? 'Looking…' : 'Look at these'}</button>
      {notes?.map(n => (
        <label key={n.id} style={{ display: 'flex', gap: 6 }}>
          <input type="checkbox" checked={ticked.has(n.id)} onChange={() => setTicked(toggle(ticked, n.id))} />
          <span style={{ minWidth: 0 }}><span style={{ color: 'var(--ide-text)' }}>{n.rule}</span><span style={{ display: 'block', color: 'var(--ide-text3)' }}>Seen in {n.seenIn.join(', ')}</span></span>
        </label>
      ))}
      {!!notes?.length && (
        <button type="button" className="btn btn-primary" disabled={!ticked.size} style={small}
          onClick={() => { onAdd(notes.filter(n => ticked.has(n.id)).map(n => n.rule)); setTicked(new Set()); setMessage('Added to the box above. Check them, then press Save rules.'); }}>
          Add ticked rules
        </button>
      )}
      {message && <span role="status">{message}</span>}
      <button type="button" onClick={() => { setProjects(null); setNotes(null); setMessage(''); }} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit', fontSize: 12, color: 'var(--ide-text3)' }}>Back</button>
    </div>
  );
}
