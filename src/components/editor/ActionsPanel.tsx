'use client';
import { CrashReportsCard } from './CrashReportsCard';
import { TestLinkCard } from './TestLinkCard';
import { useState , useEffect } from 'react';
import { useEditorStore, type FileNode } from '@/store/editor';
import { ACTIONS, GROUPS, type ActionDef, type ActionGroup } from '@/lib/dev-actions/registry';
import type { ActionResult, Finding, Severity } from '@/lib/dev-actions/types';

// Developer mode "Actions": one-click checks and drafts, grouped by what the person is trying to do.
// Nothing runs until "Run" is pressed on a card that has shown what it does and what it costs.
// Results are never written into the project unless the person presses a save button.

type RunResult = ActionResult & { cost?: number; creditsRemaining?: number };

const SEVERITY_COLOUR: Record<Severity, string> = { critical: 'var(--app-bad)', high: 'var(--app-bad)', medium: 'var(--app-warn)', low: '#8b95a5', info: '#5b9bd5' };
const LANG: Record<string, string> = { ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', css: 'css', html: 'html', json: 'json', md: 'markdown', sql: 'sql', yml: 'yaml', yaml: 'yaml' };

const card: React.CSSProperties = { border: '1px solid var(--ide-border)', borderRadius: 10, background: 'var(--bg-surface, #16181d)', overflow: 'hidden' };
const primary: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: 'none', background: 'var(--brand-accent, var(--app-accent))', color: 'var(--app-on-solid)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' };
const ghost: React.CSSProperties = { padding: '7px 12px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' };

export function fixPrompt(result: Pick<ActionResult, 'title' | 'findings'>): string {
  const lines = result.findings.filter(f => f.severity !== 'info' && f.fix).map((f, i) => `${i + 1}. ${f.title}${f.where ? ` (${f.where})` : ''}. ${f.fix}`);
  return `Fix the following problems found by "${result.title}". Keep the app's design and structure, change only what is needed, and do not add new libraries unless a fix requires one:\n\n${lines.join('\n')}`;
}

export function ActionsPanel({ projectId, onSwitchToChat, only }: { projectId: string; onSwitchToChat?: () => void; only?: ActionGroup[] }) {
  const files = useEditorStore(s => s.files);
  const setFiles = useEditorStore(s => s.setFiles);
  const pushCheckpoint = useEditorStore(s => s.pushCheckpoint);
  const credits = useEditorStore(s => s.credits);
  const setCredits = useEditorStore(s => s.setCredits);
  const [open, setOpen] = useState<string | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [name, setName] = useState('');

  // Arriving from Business tools: open the action that was asked for and bring it into view.
  useEffect(() => {
    try {
      const wanted = sessionStorage.getItem('wyber-focus-action');
      if (!wanted) return;
      sessionStorage.removeItem('wyber-focus-action');
      setOpen(wanted as never);
      setTimeout(() => document.getElementById(`action-${wanted}`)?.scrollIntoView({ block: 'center' }), 150);
    } catch { /* private mode */ }
  }, []);
  const openExisting = (tab: 'security' | 'seo') => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: tab }));

  // A restore point is kept in memory for Undo and also saved to the project's snapshots, which is what History lists.
  // The in-memory copy alone is gone on refresh, so the saved copy is what makes the name true.
  const saveRestorePoint = async (label: string) => {
    pushCheckpoint(label);
    const payload = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, (v as { content?: string }).content ?? v]));
    try {
      const res = await fetch('/api/snapshots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, label, files: payload }) });
      setSaved(res.ok ? `Saved "${label}" in History.` : `Saved "${label}" for Undo in this session only. It could not be saved to History.`);
    } catch { setSaved(`Saved "${label}" for Undo in this session only. It could not be saved to History.`); }
  };

  const run = async (def: ActionDef) => {
    setRunning(def.id); setError(null); setResult(null); setSaved(null);
    try {
      const res = await fetch('/api/dev-actions/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, actionId: def.id }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error || 'The check could not run.'); return; }
      const r = json as RunResult;
      if (typeof r.creditsRemaining === 'number') setCredits(r.creditsRemaining);
      if (r.clientAction === 'checkpoint') await saveRestorePoint(name.trim() || 'Restore point');
      setResult(r);
    } catch { setError('Could not reach the server. Nothing was charged.'); }
    finally { setRunning(null); }
  };

  const writeFiles = (extra: Record<string, string>) => {
    pushCheckpoint(`Before ${result?.title ?? 'action'}`);
    const next: Record<string, FileNode> = { ...files };
    for (const [path, content] of Object.entries(extra)) {
      const ext = path.split('.').pop() ?? '';
      next[path] = { path, content, language: (files[path] as FileNode | undefined)?.language ?? LANG[ext] ?? 'plaintext' } as FileNode;
    }
    setFiles(next);
  };

  const saveReport = () => {
    if (!result) return;
    const extra: Record<string, string> = { [`docs/wyber/reports/${result.actionId}.md`]: result.markdown };
    writeFiles(extra);
    setSaved(`Saved to docs/wyber/reports/${result.actionId}.md`);
  };

  const addFiles = () => {
    if (!result?.files) return;
    writeFiles({ ...result.files, [`docs/wyber/reports/${result.actionId}.md`]: result.markdown });
    setSaved(`Added ${Object.keys(result.files).length} file${Object.keys(result.files).length === 1 ? '' : 's'} and the report. Undo from History.`);
  };

  const fixWithAi = () => {
    if (!result) return;
    onSwitchToChat?.();
    setTimeout(() => window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: fixPrompt(result) })), 60);
  };

  const fixable = result?.findings.some(f => f.severity !== 'info' && f.fix && !/^(env-doctor|launch-kit|tests-gen|seed-data|release-notes|restore-point)$/.test(result.actionId));
  const fileCount = result?.files ? Object.keys(result.files).length : 0;

  return (
    <div style={{ padding: '14px 16px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ fontSize: 12, color: 'var(--ide-text2, var(--app-text-2))', lineHeight: 1.6 }}>
        One-click checks and drafts for your project. Each shows what it does and what it costs before it runs, and none of them changes your project unless you save the result.
        {typeof credits === 'number' && <span style={{ color: 'var(--ide-text3)' }}> You have {credits} credits.</span>}
      </div>

      {/* The answer appears above the list of checks: bring it into view, or it looks as if only the credits went. */}
      {result && (
        <div ref={showAnswer}>
          <ResultView result={result} saved={saved} fileCount={fileCount} fixable={!!fixable}
            onSave={saveReport} onAddFiles={addFiles} onFix={fixWithAi} onClose={() => { setResult(null); setSaved(null); }} />
        </div>
      )}
      {error && <div ref={showAnswer} role="alert" style={{ fontSize: 12.5, color: 'var(--app-bad)', background: 'rgba(240,82,75,0.08)', border: '1px solid rgba(240,82,75,0.25)', borderRadius: 8, padding: '10px 12px' }}>{error}</div>}

      <CrashReportsCard projectId={projectId} />
      <TestLinkCard projectId={projectId} />

      {GROUPS.filter(g => !only || only.includes(g.id)).map(g => (
        <section key={g.id} aria-label={g.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--ide-text)' }}>{g.label}</div>
            <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{g.blurb}</div>
          </div>
          {ACTIONS.filter(a => a.group === g.id && (!only || !a.opens)).map(a => {
            const isOpen = open === a.id;
            const tooPoor = typeof credits === 'number' && credits < a.credits;
            return (
              <div key={a.id} id={`action-${a.id}`} style={card}>
                <button type="button" onClick={() => setOpen(isOpen ? null : a.id)} aria-expanded={isOpen}
                  style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '11px 12px', cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center', fontFamily: 'inherit', color: 'inherit' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--ide-text)' }}>{a.label}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--ide-text3)', marginTop: 2 }}>{a.blurb}</span>
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ide-text2)', border: '1px solid var(--ide-border)', borderRadius: 999, padding: '3px 9px', whiteSpace: 'nowrap' }}>{a.credits} credits</span>
                </button>
                {isOpen && (
                  <div style={{ borderTop: '1px solid var(--ide-border)', padding: '11px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ fontSize: 12.5, color: 'var(--ide-text2)', lineHeight: 1.6 }}>{a.how}</div>
                    {a.ai && <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>Uses an AI model, so results can differ each time.</div>}
                    {a.needsPublished && <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>Needs the project to be published. It only looks at the address WyberAi gave it.</div>}
                    {a.id === 'restore-point' && (
                      <input value={name} onChange={e => setName(e.target.value)} placeholder="Name, for example before the new checkout" aria-label="Restore point name" maxLength={60}
                        style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--bg-base, #0d0e12)', color: 'var(--ide-text)', fontSize: 12.5, fontFamily: 'inherit' }} />
                    )}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      {a.opens
                        ? <button type="button" style={primary} onClick={() => openExisting(a.opens!)}>Open the scan ({a.credits} credits)</button>
                        : <button type="button" style={{ ...primary, opacity: running || tooPoor ? 0.6 : 1 }} disabled={!!running || tooPoor} onClick={() => run(a)}>
                            {running === a.id ? 'Running…' : `Run, ${a.credits} credits`}
                          </button>}
                      <button type="button" style={ghost} onClick={() => setOpen(null)}>Close</button>
                      {tooPoor && !a.opens && <span style={{ fontSize: 12, color: 'var(--app-warn)' }}>Not enough credits</span>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

// Defined outside the component so React calls it once, when the answer first appears.
const showAnswer = (el: HTMLElement | null) => { el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }

function ResultView({ result, saved, fileCount, fixable, onSave, onAddFiles, onFix, onClose }: { result: RunResult; saved: string | null; fileCount: number; fixable: boolean; onSave: () => void; onAddFiles: () => void; onFix: () => void; onClose: () => void }) {
  const [showPassed, setShowPassed] = useState(false);
  const counts = (['critical', 'high', 'medium', 'low'] as Severity[]).map(s => [s, result.findings.filter(f => f.severity === s).length] as const).filter(([, n]) => n);
  return (
    <div role="region" aria-label={`${result.title} result`} style={{ ...card, border: '1px solid var(--brand-border-accent, var(--sg-soft))' }}>
      <div style={{ padding: '12px', display: 'flex', alignItems: 'flex-start', gap: 12, borderBottom: '1px solid var(--ide-border)' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ide-text)' }}>{result.title}</div>
          <div style={{ fontSize: 12.5, color: 'var(--ide-text2)', marginTop: 4, lineHeight: 1.55 }}>{result.summary}</div>
          {counts.length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {counts.map(([s, n]) => <span key={s} style={{ fontSize: 11.5, fontWeight: 700, color: SEVERITY_COLOUR[s], border: `1px solid ${SEVERITY_COLOUR[s]}55`, borderRadius: 999, padding: '2px 8px' }}>{n} {s}</span>)}
            </div>
          )}
        </div>
        {result.score !== null && (
          <div style={{ fontSize: 22, fontWeight: 800, color: result.score >= 85 ? 'var(--app-ok)' : result.score >= 50 ? 'var(--app-warn)' : 'var(--app-bad)' }} aria-label={`Score ${result.score} out of 100`}>{result.score}<span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ide-text3)' }}>/100</span></div>
        )}
      </div>

      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {result.findings.map((f, i) => <FindingRow key={`${f.id}-${i}`} f={f} />)}
        {result.passed.length > 0 && (
          <div>
            <button type="button" style={{ ...ghost, padding: '5px 10px' }} onClick={() => setShowPassed(v => !v)}>{showPassed ? 'Hide' : 'Show'} what was fine</button>
            {showPassed && <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12.5, color: 'var(--ide-text2)', lineHeight: 1.6 }}>{result.passed.map(p => <li key={p}>{p}</li>)}</ul>}
          </div>
        )}
        <details>
          <summary style={{ fontSize: 12, color: 'var(--ide-text3)', cursor: 'pointer' }}>What this did not check</summary>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12.5, color: 'var(--ide-text2)', lineHeight: 1.6 }}>{result.notChecked.map(n => <li key={n}>{n}</li>)}</ul>
        </details>
        {result.clientAction !== 'checkpoint' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {fileCount > 0 && <button type="button" style={primary} onClick={onAddFiles}>Add {fileCount} file{fileCount === 1 ? '' : 's'} to the project</button>}
            {fixable && <button type="button" style={primary} onClick={onFix}>Fix with AI</button>}
            <button type="button" style={ghost} onClick={onSave}>Save report to the project</button>
            <button type="button" style={ghost} onClick={onClose}>Close</button>
          </div>
        )}
        {saved && <div role="status" style={{ fontSize: 12.5, color: 'var(--app-ok)' }}>{saved}</div>}
      </div>
    </div>
  );
}

function FindingRow({ f }: { f: Finding }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <span aria-hidden style={{ marginTop: 6, width: 8, height: 8, borderRadius: 999, background: SEVERITY_COLOUR[f.severity], flexShrink: 0 }} />
      <div style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--ide-text2)' }}>
        <div style={{ color: 'var(--ide-text)', fontWeight: 600 }}>{f.title}</div>
        {f.where && <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11.5, color: 'var(--ide-text3)' }}>{f.where}</div>}
        <div>{f.detail}</div>
        {f.fix && <div style={{ color: 'var(--ide-text3)' }}>Fix: {f.fix}</div>}
      </div>
    </div>
  );
}
