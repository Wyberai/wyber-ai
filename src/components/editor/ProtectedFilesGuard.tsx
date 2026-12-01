'use client';
import { useEffect, useRef, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { persistProjectFiles } from '@/lib/persist-project';
import { changedSince, protectedContents, protectedPatterns } from '@/lib/protected-files';

/**
 * Watches builds: if one changes a file the project's rules say never to change, says so and offers to put it back.
 * It does not touch how builds work.
 */
export function ProtectedFilesGuard() {
  const isGenerating = useEditorStore(s => s.isGenerating);
  const projectId = useEditorStore(s => s.project?.id);
  const before = useRef<{ projectId: string; files: Record<string, string> } | null>(null);
  const [changed, setChanged] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const unresolved = useRef(false);
  unresolved.current = changed.length > 0;

  useEffect(() => {
    const state = useEditorStore.getState();
    const id = state.project?.id;
    if (!id) return;
    if (isGenerating) {
      // A build can pause between its stages. Until a warning is answered, keep comparing with the earlier copy.
      if (unresolved.current && before.current?.projectId === id) return;
      before.current = { projectId: id, files: protectedContents(state.files, protectedPatterns(state.knowledge)) };
      return;
    }
    if (!before.current || before.current.projectId !== id) return;
    // Checked again shortly after, for files written as a build finishes.
    const check = () => {
      const start = before.current;
      if (start && start.projectId === useEditorStore.getState().project?.id) setChanged(changedSince(start.files, useEditorStore.getState().files));
    };
    check();
    const later = setTimeout(check, 4000);
    return () => clearTimeout(later);
  }, [isGenerating]);

  useEffect(() => { setChanged([]); setProblem(''); before.current = null; }, [projectId]);

  if (!changed.length || isGenerating) return null;

  const keep = () => { before.current = null; setChanged([]); setProblem(''); };

  const putBack = async () => {
    const start = before.current;
    const state = useEditorStore.getState();
    if (!start || state.project?.id !== start.projectId) return;
    setBusy(true); setProblem('');
    const next = { ...state.files };
    for (const path of changed) next[path] = { ...(state.files[path] ?? { path, language: /\.(tsx?|jsx?)$/.test(path) ? 'typescript' : 'plaintext' }), content: start.files[path] };
    state.setFiles(next);
    const saved = await persistProjectFiles(start.projectId, next, state.project?.userId);
    setBusy(false);
    if (saved) keep();
    else setProblem('Put back on screen, but not saved yet. Check the save message in chat.');
  };

  const button = { padding: '7px 14px', borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: busy ? 'default' : 'pointer' } as const;

  return (
    <div role="alertdialog" aria-label="A protected file was changed"
      style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 20, zIndex: 10000, width: 'min(440px, calc(100vw - 24px))', background: '#2a1a0a', border: '1px solid #b45309', borderRadius: 10, padding: 14, color: '#fde68a', fontSize: 13, boxShadow: '0 10px 30px rgba(0,0,0,0.45)' }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>This build changed files your project rules say never to change</div>
      <ul style={{ margin: '0 0 10px', paddingLeft: 18, maxHeight: 110, overflowY: 'auto', wordBreak: 'break-all' }}>
        {changed.map(path => <li key={path}><code>{path}</code></li>)}
      </ul>
      <p style={{ margin: '0 0 10px', fontSize: 12, color: '#fcd9a0' }}>Putting them back can break parts of this change that rely on them.</p>
      {problem && <p role="status" style={{ margin: '0 0 8px', fontSize: 12 }}>{problem}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={putBack} disabled={busy} style={{ ...button, border: 'none', background: '#f59e0b', color: '#1c1004' }}>{busy ? 'Putting back…' : 'Put them back'}</button>
        <button type="button" onClick={keep} disabled={busy} style={{ ...button, border: '1px solid #b45309', background: 'transparent', color: '#fde68a' }}>Keep the changes</button>
      </div>
    </div>
  );
}
