'use client';
import { useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { persistProjectFiles } from '@/lib/persist-project';
import { applyPull, planPull, type PlannedChange } from '@/lib/github/apply-pull';
import type { PulledChange } from '@/lib/github/pull';
import { FileDiff } from './FileDiff';

type FileNodes = ReturnType<typeof useEditorStore.getState>['files'];

const contents = (files: FileNodes): Record<string, string> => Object.fromEntries(Object.entries(files).map(([p, f]) => [p, f.content]));
const languageOf = (path: string) => (/\.(tsx?|jsx?)$/.test(path) ? 'typescript' : path.endsWith('.css') ? 'css' : path.endsWith('.html') ? 'html' : path.endsWith('.json') ? 'json' : 'plaintext');
const LABEL: Record<PlannedChange['status'], string> = { added: 'New', changed: 'Changed', removed: 'Deleted' };

async function github(body: Record<string, unknown>) {
  const res = await fetch('/api/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!res?.ok, data: (await res?.json().catch(() => null)) ?? {} };
}

/** Brings edits made on GitHub back into the project. Nothing changes until the person confirms. */
export function GitHubPull({ projectId, onPulled }: { projectId: string; onPulled: (headSha: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [found, setFound] = useState<{ headSha: string; raw: PulledChange[]; changes: PlannedChange[]; skipped: { path: string; reason: string }[] } | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const isGenerating = useEditorStore(s => s.isGenerating);

  const show = (headSha: string, raw: PulledChange[], skipped: { path: string; reason: string }[]) => {
    const changes = planPull(contents(useEditorStore.getState().files), raw);
    setFound({ headSha, raw, changes, skipped });
    // A change that would replace work done here is left unticked.
    setChosen(new Set(changes.filter(c => !c.conflict).map(c => c.path)));
  };

  const check = async () => {
    setBusy(true); setMessage(''); setFound(null);
    const { ok, data } = await github({ action: 'pull_preview', projectId });
    if (!ok) setMessage(data.error ?? 'Could not check GitHub');
    else {
      show(data.headSha, data.changes, data.skipped);
      if (!data.changes.length && !data.skipped.length) setMessage('No new changes on GitHub.');
    }
    setBusy(false);
  };

  const markSeen = async (headSha: string) => {
    const { ok } = await github({ action: 'pull_done', projectId, headSha });
    if (ok) onPulled(headSha);
    return ok;
  };

  const bringIn = async () => {
    if (!found) return;
    setBusy(true); setMessage('');
    const files = useEditorStore.getState().files;
    const local = contents(files);
    // The project may have changed since the list was shown.
    const now = planPull(local, found.raw);
    if (now.some(c => chosen.has(c.path) && c.conflict && !found.changes.find(f => f.path === c.path)?.conflict)) {
      show(found.headSha, found.raw, found.skipped);
      setMessage('The project changed while you were looking. Check the list again.');
      setBusy(false);
      return;
    }
    const picked = now.filter(c => chosen.has(c.path));

    if (picked.length) {
      const backup = await fetch('/api/snapshots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, files: local, label: 'Before getting changes from GitHub' }) }).catch(() => null);
      if (!backup?.ok) { setMessage('Could not save a restore point, so nothing was changed.'); setBusy(false); return; }
      const next: FileNodes = Object.fromEntries(Object.entries(applyPull(local, picked)).map(([path, content]) => [path, files[path]?.content === content ? files[path] : { ...(files[path] ?? { path, language: languageOf(path) }), content }])) as FileNodes;
      useEditorStore.getState().setFiles(next);
      const saved = await persistProjectFiles(projectId, next, useEditorStore.getState().project?.userId);
      if (!saved) { setMessage('The changes are on screen but not saved yet, so they are not marked as received. Check the save message in chat.'); setBusy(false); return; }
    }
    const marked = await markSeen(found.headSha);
    setFound(null);
    setMessage(!marked ? 'Could not record that these changes were received. Check again before pushing.'
      : picked.length ? `Brought in ${picked.length} file${picked.length === 1 ? '' : 's'}. History has a restore point from just before.` : 'Kept your copies.');
    setBusy(false);
  };

  const toggle = (path: string) => setChosen(prev => { const next = new Set(prev); if (!next.delete(path)) next.add(path); return next; });
  const leftOut = found ? found.changes.length - found.changes.filter(c => chosen.has(c.path)).length + found.skipped.length : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button onClick={check} disabled={busy || isGenerating} className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 13 }}>
        {busy ? 'Working…' : '↧ Get changes from GitHub'}
      </button>
      {found && (found.changes.length > 0 || found.skipped.length > 0) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}>
          {found.changes.map(c => (
            <div key={c.path}>
            <label style={{ display: 'flex', gap: 6, fontSize: 12, color: 'var(--text-primary)', alignItems: 'flex-start' }}>
              <input type="checkbox" checked={chosen.has(c.path)} onChange={() => toggle(c.path)} />
              <span style={{ minWidth: 0, wordBreak: 'break-all' }}>
                {LABEL[c.status]}: <code>{c.path}</code>
                {c.conflict && <span style={{ display: 'block', color: 'var(--red)' }}>Your copy is different from the last push. Ticking this replaces it.</span>}
              </span>
            </label>
            <FileDiff mine={useEditorStore.getState().files[c.path]?.content ?? ''} theirs={c.content ?? ''} />
            </div>
          ))}
          {found.skipped.map(s => <p key={s.path} style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-all' }}>Not brought in: {s.path} ({s.reason})</p>)}
          {leftOut > 0 && <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>For files you leave out, your next push can replace GitHub’s version with yours.</p>}
          <button onClick={bringIn} disabled={busy || isGenerating} className="btn btn-primary" style={{ justifyContent: 'center', fontSize: 13 }}>
            {chosen.size ? 'Bring in ticked changes' : 'Keep all my copies'}
          </button>
        </div>
      )}
      {message && <p role="status" style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>{message}</p>}
    </div>
  );
}
