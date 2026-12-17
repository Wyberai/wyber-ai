'use client';
import { useState } from 'react';
import { useEditorStore, type FileNode } from '@/store/editor';
import { KITS, addKit, hasKit } from '@/lib/connector-kits';
import { persistProjectFiles } from '@/lib/persist-project';

// Connectors that add tested code directly: no AI, no credits, same result every time. Shown above the longer list the AI wires up.
export function OneClickConnectors() {
  const files = useEditorStore(s => s.files);
  const setFiles = useEditorStore(s => s.setFiles);
  const pushCheckpoint = useEditorStore(s => s.pushCheckpoint);
  const [open, setOpen] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');

  const add = async (id: string) => {
    const r = addKit(files as Record<string, { content?: string }>, id, value);
    if (!r.ok) { setMessage(r.reason); return; }
    pushCheckpoint(`Before adding ${id}`);
    const next: Record<string, FileNode> = { ...files };
    for (const [path, content] of Object.entries(r.written)) next[path] = { path, content, language: 'typescript' } as FileNode;
    setFiles(next);
    // Saved straight away: before this, the add-on vanished on the next reload.
    const project = useEditorStore.getState().project;
    const saved = project?.id ? await persistProjectFiles(project.id, next as never, project.userId) : false;
    setValue(''); setMessage(saved ? 'Added. Publish again so visitors get it.' : 'Added on this screen but not saved yet. Keep this tab open and try again.');
  };

  const input = { width: '100%', padding: '8px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text)', fontSize: 12.5, fontFamily: 'inherit' } as const;
  return (
    <section aria-label="One-click connectors" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 14px' }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ide-text)' }}>One click, no AI, free</div>
      {KITS.map(k => (
        <div key={k.id} style={{ border: '1px solid var(--ide-border)', borderRadius: 9 }}>
          <button type="button" aria-expanded={open === k.id} onClick={() => { setOpen(open === k.id ? null : k.id); setValue(''); setMessage(''); }}
            style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '9px 11px', cursor: 'pointer', color: 'inherit', fontFamily: 'inherit' }}>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--ide-text)' }}>{k.name}{hasKit(files as Record<string, { content?: string }>, k.id) ? ' · added' : ''}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--ide-text3)' }}>{k.does}</span>
          </button>
          {open === k.id && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0 11px 11px' }}>
              <label style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{k.label}
                <input value={value} onChange={e => setValue(e.target.value)} placeholder={k.placeholder} style={{ ...input, marginTop: 4 }} />
              </label>
              {message && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{message}</div>}
              <button type="button" onClick={() => add(k.id)} style={{ alignSelf: 'flex-start', padding: '7px 13px', borderRadius: 7, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Add to my app</button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
