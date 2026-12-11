'use client';
import { agentHas, GITHUB_PANEL_NOTE } from '@/lib/connection-notes';
import { useState, useEffect } from 'react';
import { useEditorStore } from '@/store/editor';
import { GitHubPull } from './GitHubPull';
import { ShipCard } from './ShipCard';
import { GitHubBranches } from './GitHubBranches';
import { DeveloperModeLink } from '@/components/editor/ViewChoice';
import { useViewMode } from '@/lib/view-mode';
import { vercelImportUrl } from '@/lib/vercel-link';
import { OwnVercelDeploy } from './OwnVercelDeploy';
import { OwnNetlifyDeploy } from './OwnNetlifyDeploy';

interface Repo { id: number; name: string; full_name: string; private: boolean; }

interface Props { userId?: string; projectId?: string; githubRepo?: string | null; lastCommitSha?: string | null; }

export function GitHubPanel({ userId, projectId, githubRepo, lastCommitSha }: Props) {
  // Simple view offers one action, backing up. Branches, pull requests and getting changes are in Developer view.
  const { developer } = useViewMode();
  const { files } = useEditorStore();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [connected, setConnected] = useState(!!githubRepo);
  const [currentRepo, setCurrentRepo] = useState(githubRepo ?? '');
  const [committing, setCommitting] = useState(false);
  const [lastCommit, setLastCommit] = useState(lastCommitSha ?? '');
  const [commitMsg, setCommitMsg] = useState('');
  const [newRepoName, setNewRepoName] = useState('');
  const [showNewRepo, setShowNewRepo] = useState(false);
  const [status, setStatus] = useState('');
  // Until the server has answered we do not know whether this person may use GitHub here, so no controls are shown.
  const [checking, setChecking] = useState(true);
  const [ownerOnlyMessage, setOwnerOnlyMessage] = useState('');
  const [behind, setBehind] = useState('');
  const [pullRequestUrl, setPullRequestUrl] = useState('');
  // Changes when the branch does, so a list of changes read from the old branch is thrown away.
  const [branch, setBranch] = useState('');

  useEffect(() => {
    fetchRepos().catch(() => {}).finally(() => setChecking(false));
  }, [userId, projectId]);

  const fetchRepos = async () => {
    const res = await fetch(`/api/github?projectId=${projectId ?? ''}`); // the server identifies the user from the session; no user id in the URL
    const data = await res.json().catch(() => ({}));
    if (data.ownerOnly) { setOwnerOnlyMessage(data.message); return; }
    if (data.repos) { setRepos(data.repos); setConnected(true); }
    else if (data.error) setStatus(`Failed: ${data.error}`);
    if (data.linkedRepo) { setCurrentRepo(data.linkedRepo); setLastCommit(data.lastCommitSha ?? ''); }
  };

  const linkRepo = async (fullName: string) => {
    if (!fullName) return;
    setStatus('Linking repo...');
    const res = await fetch('/api/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'link_repo', projectId, repoName: fullName }) });
    const data = await res.json().catch(() => ({}));
    if (data.repo) { setCurrentRepo(data.repo.full_name); setLastCommit(''); setStatus('Repo linked'); }
    else setStatus(`Failed: ${data.error ?? 'could not link that repo'}`);
  };

  const connectGitHub = () => {
    // /api/auth/github reads `projectId` (not `next`) to encode the post-OAuth
    // redirect target — this used to send the wrong param name, so connecting
    // GitHub from inside a project always bounced back to the dashboard
    // instead of returning here.
    window.location.href = `/api/auth/github?projectId=${projectId}`;
  };

  const createRepo = async () => {
    if (!newRepoName.trim()) return;
    setStatus('Creating repo...');
    const res = await fetch('/api/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create_repo', userId, projectId, repoName: newRepoName.trim() }) });
    const data = await res.json().catch(() => ({}));
    if (data.repo) { setCurrentRepo(data.repo.full_name); setLastCommit(''); setShowNewRepo(false); setStatus('Repo created'); }
    else setStatus(`Failed: ${data.error ?? 'could not create the repo'}`);
  };

  const commit = async (force = false) => {
    if (!currentRepo || !projectId) return;
    setCommitting(true);
    setBehind('');
    setStatus('Pushing to GitHub...');
    const res = await fetch('/api/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'push', userId, projectId, files, commitMessage: commitMsg || undefined, force }) });
    const data = await res.json().catch(() => ({}));
    if (data.sha) { setLastCommit(data.sha); setCommitMsg(''); setStatus(`Committed ${data.sha.slice(0, 7)}`); }
    else if (data.behind) { setBehind(data.error); setStatus(''); }
    else setStatus(`Failed: ${data.error ?? 'push did not complete'}`);
    setCommitting(false);
  };

  const sendForReview = async () => {
    if (!currentRepo || !projectId) return;
    setCommitting(true); setBehind(''); setPullRequestUrl('');
    setStatus('Creating a pull request...');
    const res = await fetch('/api/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'pull_request', projectId, files, commitMessage: commitMsg || undefined }) }).catch(() => null);
    const data = (await res?.json().catch(() => null)) ?? {};
    if (data.pullRequest) { setPullRequestUrl(data.pullRequest.url); setCommitMsg(''); setStatus(`Pull request created on branch ${data.pullRequest.branch}`); }
    else setStatus(`Failed: ${data.error ?? 'could not create the pull request'}`);
    setCommitting(false);
  };

  // GitHub connected in Settings → Integrations is a different connection (for the AI agents' tools). Say so, rather than leave this looking broken.
  const [agentGithub, setAgentGithub] = useState(false);
  useEffect(() => { fetch('/api/composio/connections').then(r => (r.ok ? r.json() : null)).then(j => setAgentGithub(agentHas(j?.connections, 'github'))).catch(() => {}); }, []);

  if (checking) return <p style={{ padding: 16, margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Checking GitHub…</p>;

  if (ownerOnlyMessage) return <p style={{ padding: 16, margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--text-secondary)' }}>{ownerOnlyMessage}</p>;

  if (!connected) return (
    <div style={{ padding: 16 }}>
      {agentGithub && <p role="note" style={{ fontSize: 12, lineHeight: 1.55, color: '#fbbf24', marginBottom: 10 }}>{GITHUB_PANEL_NOTE}</p>}
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14 }}>Connect GitHub to push this project’s code to your own repository. Each push is one commit.</p>
      <button onClick={connectGitHub} className="btn" style={{ width: '100%', justifyContent: 'center', fontSize: 13 }}>Connect GitHub ↗</button>
      <div style={{ marginTop: 12 }}><OwnVercelDeploy projectId={projectId} /><OwnNetlifyDeploy projectId={projectId} /></div>
    </div>
  );

  return (
    <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {projectId && (
        <ShipCard projectId={projectId} repo={currentRepo} lastCommit={lastCommit} files={files}
          onRepo={name => { setCurrentRepo(name); setLastCommit(''); }} onPushed={setLastCommit} />
      )}

      {/* Repo selector */}
      <div>
        <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>Repository</label>
        {currentRepo ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--green)', flex: 1, fontFamily: 'monospace' }}>{currentRepo}</span>
            <a href={`https://github.com/${currentRepo}`} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--text-muted)', textDecoration: 'none' }}>↗</a>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <select aria-label="Repository" onChange={e => linkRepo(e.target.value)} style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-primary)', fontSize: 12, outline: 'none' }}>
              <option value="">Select a repo...</option>
              {repos.map(r => <option key={r.id} value={r.full_name}>{r.full_name}{r.private ? ' 🔒' : ''}</option>)}
            </select>
            <button onClick={() => setShowNewRepo(v => !v)} className="btn btn-ghost" style={{ fontSize: 12 }}>+ Create new repo</button>
          </div>
        )}
      </div>

      {showNewRepo && (
        <div style={{ display: 'flex', gap: 6 }}>
          <input aria-label="repo-name" value={newRepoName} onChange={e => setNewRepoName(e.target.value)} placeholder="repo-name" style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-primary)', fontSize: 12, outline: 'none' }} />
          <button onClick={createRepo} className="btn btn-primary" style={{ fontSize: 12 }}>Create</button>
        </div>
      )}

      {developer && currentRepo && projectId && (
        <GitHubBranches projectId={projectId} repo={currentRepo} disabled={committing}
          onChanged={(name, sha) => { setBranch(name); setLastCommit(sha ?? ''); setBehind(''); setPullRequestUrl(''); setStatus(''); }} />
      )}

      {/* Commit */}
      {currentRepo && (
        <>
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--text-muted)' }}>Each push also sends your project documents in docs/wyber. They quote your requests and project knowledge, so check who can see the repository.</p>
          {developer && <input aria-label="Commit message (optional)" value={commitMsg} onChange={e => setCommitMsg(e.target.value)} placeholder="Commit message (optional)" style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-primary)', fontSize: 12, outline: 'none' }} />}
          <button onClick={() => commit()} disabled={committing} className="btn btn-primary" style={{ justifyContent: 'center', fontSize: 13 }}>
            {committing ? '⟳ Pushing...' : developer ? '↥ Push to GitHub' : '↥ Back up my code'}
          </button>
          {developer && <button onClick={sendForReview} disabled={committing} className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 13 }}>
            Send as a pull request instead
          </button>}
          {pullRequestUrl && <a href={pullRequestUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--text-primary)' }}>Open the pull request on GitHub ↗</a>}
          {behind && (
            <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--red)' }}>
              <span>{behind}</span>
              {developer
                ? <button onClick={() => commit(true)} disabled={committing} className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 12 }}>Push anyway</button>
                // Replacing work on GitHub is not offered where the differences cannot be looked at.
                : <DeveloperModeLink what="to look at what is on GitHub before deciding" />}
            </div>
          )}
          {!developer && <DeveloperModeLink what="branches, pull requests, getting changes" />}
          {developer && projectId && lastCommit && <GitHubPull key={`${currentRepo}:${branch}`} projectId={projectId} onPulled={sha => { setLastCommit(sha); setBehind(''); }} />}
        </>
      )}

      {/* Status */}
      {status && <p style={{ fontSize: 12, color: status.includes('ailed') ? 'var(--red)' : 'var(--green)', margin: 0 }}>{status}</p>}

      {/* Last commit */}
      {lastCommit && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>Last commit:</span>
          <code style={{ background: 'var(--bg-overlay)', padding: '1px 5px', borderRadius: 3 }}>{lastCommit.slice(0, 7)}</code>
        </div>
      )}

      {/* Straight into the person's own Vercel account with the token saved in Settings (shown only while the own-keys feature is on). */}
      <OwnVercelDeploy projectId={projectId} /><OwnNetlifyDeploy projectId={projectId} />

      {/* Host it on the person's own Vercel account: Vercel's own import page opens with this repository chosen. Nothing is sent from here. */}
      {currentRepo && lastCommit && (
        <a href={vercelImportUrl(currentRepo)} target="_blank" rel="noreferrer" className="btn btn-ghost" style={{ justifyContent: 'center', fontSize: 12, textDecoration: 'none' }}>
          ▲ Deploy to Vercel ↗
        </a>
      )}
    </div>
  );
}
