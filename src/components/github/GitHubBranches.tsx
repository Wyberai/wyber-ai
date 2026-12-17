'use client';
import { useEffect, useState } from 'react';

const field = { padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-primary)', fontSize: 12, outline: 'none', minWidth: 0 } as const;

async function github(body: Record<string, unknown>) {
  const res = await fetch('/api/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!res?.ok, data: (await res?.json().catch(() => null)) ?? {} };
}

interface Props {
  projectId: string;
  repo: string;
  disabled?: boolean;
  /** Called once the project is on another branch, with the commit to compare from next. */
  onChanged: (branch: string, lastCommitSha: string | null) => void;
}

/** Which branch the project pushes to and gets changes from. */
export function GitHubBranches({ projectId, repo, disabled, onChanged }: Props) {
  const [list, setList] = useState<{ branches: string[]; current: string; more: boolean } | null>(null);
  const [target, setTarget] = useState('');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setList(null); setTarget(''); setMessage('');
    github({ action: 'branches', projectId }).then(({ ok, data }) => {
      if (!current) return;
      if (ok) setList(data);
      else { setFailed(true); setMessage(data.error ?? 'Could not read the branches'); }
    });
    return () => { current = false; };
  }, [projectId, repo]);

  const change = async (action: 'switch_branch' | 'create_branch', branch: string) => {
    setBusy(true); setMessage(''); setFailed(false);
    const { ok, data } = await github({ action, projectId, branch });
    setBusy(false);
    if (!ok) { setFailed(true); setMessage(data.error ?? 'The branch was not changed'); return; }
    setList(prev => prev && { ...prev, current: data.branch, branches: prev.branches.includes(data.branch) ? prev.branches : [...prev.branches, data.branch] });
    setTarget(''); setNaming(false); setName('');
    setMessage(action === 'create_branch'
      ? `Created ${data.branch}. Your next push goes there.`
      : `Now on ${data.branch}. Use “Get changes from GitHub” to see what is different there before you push.`);
    onChanged(data.branch, data.lastCommitSha);
  };

  if (!list) return message ? <p role="alert" style={{ margin: 0, fontSize: 12, color: 'var(--red)' }}>{message}</p> : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ fontSize: 12, color: 'var(--text-muted)' }} htmlFor="github-branch">Branch</label>
      <div style={{ display: 'flex', gap: 6 }}>
        <select id="github-branch" value={target || list.current} disabled={busy || disabled} onChange={e => { setTarget(e.target.value === list.current ? '' : e.target.value); setMessage(''); }} style={{ ...field, flex: 1 }}>
          {!list.branches.includes(list.current) && <option value={list.current}>{list.current}</option>}
          {list.branches.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
        <button type="button" className="btn btn-ghost" onClick={() => { setNaming(v => !v); setTarget(''); }} disabled={busy || disabled} style={{ fontSize: 12 }}>New branch</button>
      </div>
      {list.more && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Only the first {list.branches.length} branches are listed.</span>}
      {target && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>Your project’s files stay as they are. Your next push will put them on <strong>{target}</strong>.</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-primary" onClick={() => change('switch_branch', target)} disabled={busy || disabled} style={{ fontSize: 12 }}>{busy ? 'Switching…' : 'Switch branch'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setTarget('')} disabled={busy} style={{ fontSize: 12 }}>Cancel</button>
          </div>
        </div>
      )}
      {naming && (
        <div style={{ display: 'flex', gap: 6 }}>
          <input aria-label="New branch name" value={name} onChange={e => setName(e.target.value)} placeholder="new-branch-name" style={{ ...field, flex: 1 }} />
          <button type="button" className="btn btn-primary" onClick={() => change('create_branch', name.trim())} disabled={busy || disabled || !name.trim()} style={{ fontSize: 12 }}>{busy ? 'Creating…' : 'Create'}</button>
        </div>
      )}
      {message && <p role={failed ? 'alert' : 'status'} style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: failed ? 'var(--red)' : 'var(--text-secondary)' }}>{message}</p>}
    </div>
  );
}
