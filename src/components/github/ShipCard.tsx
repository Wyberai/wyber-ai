'use client';
import { useEffect, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { vercelImportUrl } from '@/lib/vercel-link';
import { repoNames } from '@/lib/github/repo-name';

type Preview = { number: number; url: string; sha: string; siteUrl?: string };
type Props = {
  projectId: string; repo: string; lastCommit: string; files: Record<string, unknown>;
  onRepo: (fullName: string) => void; onPushed: (sha: string) => void;
};

async function send(body: Record<string, unknown>) {
  const res = await fetch('/api/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return ((await res?.json().catch(() => null)) ?? { error: 'Could not reach the server.' }) as {
    repo?: { full_name: string }; sha?: string; preview?: Preview | null; promoted?: string; current?: boolean; error?: string;
  };
}

// Commit and push in one press, then promote in one press, on the person's own GitHub repository.
export function ShipCard({ projectId, repo, lastCommit, files, onRepo, onPushed }: Props) {
  const name = useEditorStore(s => s.project?.name);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');

  const refresh = async () => {
    if (!repo || !lastCommit) return;
    const data = await send({ action: 'ship_status', projectId });
    if (data.preview !== undefined) setPreview(data.preview);
  };
  useEffect(() => { setPreview(null); void refresh(); }, [repo, projectId]);

  const push = async () => {
    setBusy('push'); setProblem(''); setMessage('');
    let target = repo;
    // No repository yet: make a private one named after the project.
    if (!target) {
      for (const candidate of repoNames(name)) {
        const made = await send({ action: 'create_repo', projectId, repoName: candidate });
        if (made.repo) { target = made.repo.full_name; onRepo(target); break; }
        if (!/already exists|creation failed/i.test(made.error ?? '')) { setProblem(made.error ?? 'Could not create the repository.'); break; }
      }
      if (!target) { setBusy(''); setProblem(p => p || 'Could not create the repository. Choose one below.'); return; }
    }
    const data = await send({ action: 'preview', projectId, files });
    if (data.preview) { setPreview(data.preview); setMessage('Pushed to preview. Nothing live has changed.'); }
    else if (data.sha) { onPushed(data.sha); setMessage('First push done. From now on, changes go to a preview first.'); }
    else setProblem(data.error ?? 'The push did not complete.');
    setBusy('');
  };

  const goLive = async () => {
    if (!preview) return;
    setBusy('promote'); setProblem(''); setMessage('');
    const data = await send({ action: 'promote', projectId, headSha: preview.sha });
    if (data.promoted) {
      setPreview(null);
      if (data.current) onPushed(data.promoted);
      setMessage(data.current ? 'Promoted to your main branch.' : 'Promoted. GitHub also has edits that are not here yet: use Get changes below.');
    } else setProblem(data.error ?? 'Could not promote it.');
    setBusy('');
  };

  const small = { margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--text-muted)' } as const;
  const link = { fontSize: 12, color: 'var(--text-primary)' } as const;
  return (
    <div data-testid="ship-card" style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Ship it</div>
      <button onClick={push} disabled={!!busy} className="btn btn-primary" style={{ justifyContent: 'center', fontSize: 13 }}>
        {busy === 'push' ? 'Pushing…' : !repo ? 'Create private repository and push' : lastCommit ? 'Push to preview' : 'Push to GitHub'}
      </button>
      {preview && (
        <>
          <button onClick={goLive} disabled={!!busy} className="btn" style={{ justifyContent: 'center', fontSize: 13 }}>
            {busy === 'promote' ? 'Promoting…' : 'Promote to live'}
          </button>
          {preview.siteUrl
            ? <a href={preview.siteUrl} target="_blank" rel="noreferrer" style={link}>Open the preview ↗</a>
            : <button onClick={() => void refresh()} className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 12 }}>Check for the preview address</button>}
          <a href={preview.url} target="_blank" rel="noreferrer" style={link}>See what changed on GitHub ↗</a>
        </>
      )}
      {repo && lastCommit && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <a href={vercelImportUrl(repo)} target="_blank" rel="noreferrer" className="btn"
            style={{ justifyContent: 'center', fontSize: 13, textDecoration: 'none', border: '1px solid var(--accent, var(--app-accent))', color: 'var(--accent, var(--app-accent))', background: 'transparent' }}>▲ Connect Vercel to this repository ↗</a>
          <p style={small}>Opens Vercel with this repository ready to import. Choose your account and press Deploy once; after that Vercel builds every preview and puts each promotion live.</p>
        </div>
      )}
      {message && <p role="status" style={{ ...small, color: 'var(--green)' }}>{message}</p>}
      {problem && <p role="alert" style={{ ...small, color: 'var(--red)' }}>{problem}</p>}
    </div>
  );
}
