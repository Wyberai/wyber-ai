'use client';
import { useEffect, useRef, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { persistProjectFiles } from '@/lib/persist-project';
import { changedSince, protectedContents, protectedPatterns } from '@/lib/protected-files';
import { unapprovedPackages, usedPackages } from '@/lib/package-rules';

/**
 * Watches builds: if one changes a file the project's rules say never to change, says so and offers to put it back.
 * It does not touch how builds work.
 */
export function ProtectedFilesGuard() {
  const isGenerating = useEditorStore(s => s.isGenerating);
  const projectId = useEditorStore(s => s.project?.id);
  const before = useRef<{ projectId: string; files: Record<string, string> } | null>(null);
  const [changed, setChanged] = useState<string[]>([]);
  // The same watch for the package rules: what was in use before the build, and what it added against the rules.
  const packagesBefore = useRef<{ projectId: string; names: string[] } | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const unresolved = useRef(false);
  unresolved.current = changed.length > 0;

  useEffect(() => {
    const state = useEditorStore.getState();
    const id = state.project?.id;
    if (!id) return;
    if (isGenerating) {
      // Kept from the first stage of a build, so that a pause between stages does not hide what an earlier one added.
      if (packagesBefore.current?.projectId !== id) packagesBefore.current = { projectId: id, names: usedPackages(state.files) };
      // A build can pause between its stages. Until a warning is answered, keep comparing with the earlier copy.
      if (unresolved.current && before.current?.projectId === id) return;
      before.current = { projectId: id, files: protectedContents(state.files, protectedPatterns(state.knowledge)) };
      return;
    }
    const checkPackages = () => {
      const start = packagesBefore.current;
      const now = useEditorStore.getState();
      if (!start || start.projectId !== now.project?.id) return;
      const request = [...now.messages].reverse().find(m => m.role === 'user')?.content;
      setAdded(unapprovedPackages(start.names, now.files, now.knowledge, typeof request === 'string' ? request : ''));
    };
    checkPackages();
    const packagesLater = setTimeout(checkPackages, 4000);
    if (!before.current || before.current.projectId !== id) return () => clearTimeout(packagesLater);
    // Checked again shortly after, for files written as a build finishes.
    const check = () => {
      const start = before.current;
      if (start && start.projectId === useEditorStore.getState().project?.id) setChanged(changedSince(start.files, useEditorStore.getState().files));
    };
    check();
    const later = setTimeout(check, 4000);
    return () => { clearTimeout(later); clearTimeout(packagesLater); };
  }, [isGenerating]);

  useEffect(() => { setChanged([]); setProblem(''); before.current = null; setAdded([]); packagesBefore.current = null; }, [projectId]);

  if ((!changed.length && !added.length) || isGenerating) return null;

  const donePackages = () => { setAdded([]); packagesBefore.current = null; };
  if (!changed.length) {
    const ask = () => {
      window.dispatchEvent(new CustomEvent('wyber-request-mobile-view', { detail: 'chat' }));
      window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: `Do the last change without adding these packages: ${added.join(', ')}. Remove them, and keep what I asked for working.` }));
      donePackages();
    };
    const choice = { padding: '7px 14px', borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: 'pointer' } as const;
    return (
      <div role="alertdialog" aria-label="A new package was added"
        style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 20, zIndex: 10000, width: 'min(440px, calc(100vw - 24px))', background: '#2a1a0a', border: '1px solid #b45309', borderRadius: 10, padding: 14, color: '#fde68a', fontSize: 13, boxShadow: '0 10px 30px rgba(0,0,0,0.45)' }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>This build added packages your project rules did not allow</div>
        <ul style={{ margin: '0 0 10px', paddingLeft: 18, maxHeight: 110, overflowY: 'auto', wordBreak: 'break-all', listStyle: 'disc' }}>
          {added.map(name => <li key={name}><code>{name}</code></li>)}
        </ul>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={ask} style={{ ...choice, border: 'none', background: 'var(--app-warn)', color: '#1c1004' }}>Write a removal request in chat</button>
          <button type="button" onClick={donePackages} style={{ ...choice, border: '1px solid #b45309', background: 'transparent', color: '#fde68a' }}>Keep them</button>
        </div>
      </div>
    );
  }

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
        <button type="button" onClick={putBack} disabled={busy} style={{ ...button, border: 'none', background: 'var(--app-warn)', color: '#1c1004' }}>{busy ? 'Putting back…' : 'Put them back'}</button>
        <button type="button" onClick={keep} disabled={busy} style={{ ...button, border: '1px solid #b45309', background: 'transparent', color: '#fde68a' }}>Keep the changes</button>
      </div>
    </div>
  );
}
