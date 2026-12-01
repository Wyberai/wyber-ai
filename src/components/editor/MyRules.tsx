'use client';
import { useEffect, useState } from 'react';
import { MAX_USER_RULES } from '@/lib/user-rules';
import { addToRules } from '@/lib/memory/learn';
import { LearnFromProjects } from './LearnFromProjects';

const EXAMPLE = 'For example:\n- Use British spelling\n- Show prices in rupees\n- Keep screens simple, with large buttons';

/** The user's personal rules, shown under project knowledge. They apply to every project the user builds. */
export function MyRules() {
  const [ready, setReady] = useState(false);
  const [content, setContent] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [saved, setSaved] = useState({ content: '', enabled: true });
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetch('/api/user-rules')
      .then(r => (r.ok ? r.json() : { available: false }))
      .then(d => {
        if (!d.available) return;
        setContent(d.content); setEnabled(d.enabled); setSaved({ content: d.content, enabled: d.enabled }); setReady(true);
      })
      .catch(() => {});
  }, []);

  // Hidden until it can really load and save.
  if (!ready) return null;

  const changed = content !== saved.content || enabled !== saved.enabled;
  const save = async () => {
    setStatus('Saving…');
    const res = await fetch('/api/user-rules', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, enabled }) }).catch(() => null);
    if (res?.ok) { setSaved({ content, enabled }); setStatus('Saved'); }
    else setStatus((await res?.json().catch(() => null))?.error ?? 'Could not save your rules');
  };

  return (
    <div style={{ flexShrink: 0, maxHeight: '60%', overflowY: 'auto', borderTop: '1px solid var(--ide-border)', padding: '10px 14px' }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ide-text)', fontSize: 12, fontWeight: 700, textAlign: 'left' }}>
        <span>My rules (all projects){saved.content.trim() ? (saved.enabled ? ' · on' : ' · off') : ''}</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--ide-text2)' }}>How you like things built. Used on every build you run, in all your projects. Your latest message and project knowledge come first. To leave a project out, such as a client’s, add the line “Don’t use my rules” to its knowledge. Don’t put passwords or keys here.</p>
          <textarea aria-label="My rules" value={content} maxLength={MAX_USER_RULES} rows={7} placeholder={EXAMPLE}
            onChange={e => { setContent(e.target.value); setStatus(''); }}
            style={{ width: '100%', resize: 'vertical', background: 'var(--bg-elevated)', border: '1px solid var(--ide-border)', borderRadius: 8, padding: 10, color: 'var(--ide-text)', fontSize: 12, lineHeight: 1.6, fontFamily: 'var(--font-mono, monospace)' }} />
          <LearnFromProjects onAdd={rules => { setContent(current => addToRules(current, rules).slice(0, MAX_USER_RULES)); setStatus(''); }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ide-text2)' }}>
            <input type="checkbox" checked={enabled} onChange={e => { setEnabled(e.target.checked); setStatus(''); }} />
            Use these rules in my builds
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={!changed} onClick={save} style={{ fontSize: 12 }}>Save rules</button>
            <span role="status" style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{status || `${content.length} / ${MAX_USER_RULES}`}</span>
          </div>
        </div>
      )}
    </div>
  );
}
