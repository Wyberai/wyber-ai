'use client';
import { useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { useViewMode } from '@/lib/view-mode';
import { plainHolding, readScoreDoc } from '@/lib/launch-pack/read-score';

// The launch kit as the person sees it. General view: one number and the few things only they can do, in plain words. Developer view: the
// groups behind the number and the files, one press from opening each. Nothing here is computed in the browser; it reads the files the build
// wrote (BUILD_SCORE.md and friends) and asks the server to rebuild them on request.

const card: React.CSSProperties = { padding: 12, borderRadius: 10, border: '1px solid var(--ide-border)', fontSize: 13, lineHeight: 1.6, color: 'var(--ide-text)', background: 'var(--bg-elevated)' };
const btn: React.CSSProperties = { padding: '6px 11px', borderRadius: 7, border: '1px solid rgba(14,165,233,0.4)', background: 'rgba(14,165,233,0.1)', color: 'var(--app-accent)', fontSize: 12, fontWeight: 600, cursor: 'pointer' };

export function LaunchKitCard() {
  const { developer } = useViewMode();
  const files = useEditorStore(s => s.files);
  const projectId = useEditorStore(s => s.project?.id);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const docText = (p: string) => { const f = (files as Record<string, { content?: string }>)[p]; return f?.content };
  const score = readScoreDoc(docText('BUILD_SCORE.md'));
  const hasCode = Object.keys(files ?? {}).some(p => /\.(tsx?|jsx?|html)$/.test(p) && !p.startsWith('docs/'));
  const docs = Object.keys(files ?? {}).filter(p => p.startsWith('docs/wyber/')).length;
  if (!hasCode || !projectId) return null;

  const run = async (refresh: boolean) => {
    setBusy(true); setNote('');
    try {
      const r = await fetch('/api/launch-pack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, refresh }) });
      if (r.status === 404) return setNote('The launch kit is not switched on yet.');
      if (!r.ok) return setNote('Could not check just now. Nothing changed.');
      const j = await r.json() as { files?: Record<string, { path: string; content: string; language: string }> };
      if (j.files && Object.keys(j.files).length) { const s = useEditorStore.getState(); s.setFiles({ ...s.files, ...j.files }); }
      setNote('Checked again.');
    } catch { setNote('Network error. Nothing changed.'); }
    finally { setBusy(false); }
  };
  const open = (p: string) => { const s = useEditorStore.getState(); s.openFile(p); s.setActiveFile(p); };

  if (!score) {
    return (
      <div style={card} data-testid="launch-kit-card">
        <strong>Launch kit</strong>
        <div style={{ color: 'var(--ide-text2)', marginTop: 4 }}>{developer ? 'No BUILD_SCORE.md yet. Add the launch kit: project files, security and launch checklists, privacy and terms drafts.' : 'Add your launch kit: a security and launch checklist, privacy and terms drafts, and a score for how ready this is to share.'}</div>
        <div style={{ marginTop: 8 }}><button type="button" style={btn} disabled={busy} onClick={() => run(false)}>{busy ? 'Working…' : 'Add launch kit'}</button> {note ? <span style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{note}</span> : null}</div>
      </div>
    );
  }

  return (
    <div style={card} data-testid="launch-kit-card">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <strong>Launch kit</strong>
        <span style={{ fontSize: 22, fontWeight: 800, color: score.meets ? 'var(--app-ok)' : 'var(--app-warn)' }}>{score.total}<span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ide-text3)' }}> out of 100</span></span>
      </div>
      {developer ? (
        <>
          <table style={{ width: '100%', fontSize: 12, marginTop: 6, borderCollapse: 'collapse' }}><tbody>
            {score.groups.map(g => <tr key={g.label}><td style={{ padding: '2px 0' }}>{g.label}</td><td style={{ textAlign: 'right' }}>{g.points} / {g.outOf}</td></tr>)}
          </tbody></table>
          <div style={{ marginTop: 6, color: 'var(--ide-text2)', fontSize: 12 }}>{docs} project files in docs/wyber/. Fix the items below, then check again.</div>
        </>
      ) : (
        <div style={{ marginTop: 4, color: 'var(--ide-text2)' }}>{score.meets ? 'This is ready to share. A few steps are only yours to take:' : 'Nearly there. These are what is holding it back:'}</div>
      )}
      {score.holdingBack.length > 0 && (
        <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: 'var(--ide-text2)', fontSize: 12 }}>
          {score.holdingBack.slice(0, developer ? 8 : 4).map(h => <li key={h}>{developer ? h : plainHolding(h)}</li>)}
        </ul>
      )}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        <button type="button" style={btn} onClick={() => open('LAUNCH_CHECKLIST.md')}>{developer ? 'Open LAUNCH_CHECKLIST.md' : 'See the full checklist'}</button>
        <button type="button" style={btn} onClick={() => open('SECURITY.md')}>{developer ? 'Open SECURITY.md' : 'See the security checklist'}</button>
        {developer && <button type="button" style={btn} onClick={() => open('BUILD_SCORE.md')}>Open BUILD_SCORE.md</button>}
        <button type="button" style={btn} disabled={busy} onClick={() => run(true)}>{busy ? 'Checking…' : 'Check again'}</button>
      </div>
      {note ? <div style={{ fontSize: 12, color: 'var(--ide-text2)', marginTop: 6 }}>{note}</div> : null}
    </div>
  );
}
