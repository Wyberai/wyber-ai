'use client';
import { useState } from 'react';
import { scoreOf, fixFor, headline } from '@/lib/agent-ready/score';
import type { BenchReport, Step } from '@/lib/agent-ready/bench';
import { SiteAssistantSwitch } from './SiteAssistantSwitch';

// "Can an AI assistant use my site?" The agent test bench run on the owner's published site, shown as one score and a short list of
// things to fix, each with one button. Nothing is sent to anyone: the test makes its tool calls in test mode.
// The fixes use what the editor already has: say where to set up where requests go (the plugin tray beside the chat box), or ask the builder (the normal chat edit),
// or say "press Publish". It never publishes or edits anything by itself.

const COLOR = { pass: '#34D399', warn: '#F59E0B', fail: '#EF4444', skip: '#7a8296' } as const;
const MARK = { pass: '✓', warn: '!', fail: '✗', skip: '–' } as const;
const scoreColor = (n: number) => (n >= 85 ? COLOR.pass : n >= 50 ? COLOR.warn : COLOR.fail);

interface Result { report: BenchReport; text: string }

export function AgentReadyPanel({ projectId, onSwitchToChat }: { projectId: string; onSwitchToChat?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [showPassed, setShowPassed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hint, setHint] = useState('');

  const run = async () => {
    if (!projectId) { setError('Open a saved project first.'); return; }
    setBusy(true); setError(''); setHint('');
    try {
      const res = await fetch('/api/agent-test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setResult(null); setError(json.error || 'The test could not be run.'); }
      else setResult(json as Result);
    } catch { setError('The test could not be run. Check your connection and try again.'); }
    setBusy(false);
  };

  const apply = (step: Step) => {
    const fix = fixFor(step);
    if (!fix) return;
    setHint('');
    if (fix.kind === 'chat') {
      onSwitchToChat?.();
      setTimeout(() => window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: fix.prompt })), 60);
    } else setHint(fix.hint);
  };

  const copy = async () => {
    if (!result) return;
    try { await navigator.clipboard.writeText(result.text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the text is still on screen */ }
  };

  const report = result?.report;
  const score = report ? scoreOf(report) : 0;
  const todo = (report?.steps ?? []).filter(s => s.status === 'fail' || s.status === 'warn').sort((a, b) => (a.status === b.status ? 0 : a.status === 'fail' ? -1 : 1));
  const passed = (report?.steps ?? []).filter(s => s.status === 'pass');
  const skipped = (report?.steps ?? []).filter(s => s.status === 'skip');

  return (
    <>
    <SiteAssistantSwitch projectId={projectId} />
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 16px' }}>
      <div>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ide-text3, var(--text3))', textTransform: 'uppercase', letterSpacing: '0.08em' }}>AI assistants</div>
        <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.55, color: 'var(--ide-text2, var(--text2))' }}>
          People now ask an assistant to find and contact a business for them. This tests your published site the way an assistant would use it. Nothing is sent to you or anyone else.
        </p>
      </div>

      <button type="button" onClick={run} disabled={busy}
        style={{ padding: '9px 12px', borderRadius: 8, border: 'none', background: 'var(--brand-accent, var(--sky))', color: '#03111c', fontWeight: 700, fontSize: 12.5, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.7 : 1 }}>
        {busy ? 'Testing your site…' : report ? 'Run the test again' : 'Test my site with an assistant'}
      </button>

      {error && <div role="alert" style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.35)', background: 'rgba(239,68,68,0.08)', color: '#EF4444', fontSize: 12.5 }}>{error}</div>}

      {report && (
        <>
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', borderRadius: 12, border: '1px solid var(--ide-border, var(--border))', background: 'var(--bg-elevated, var(--bg2))' }}>
            <div aria-label={`Score ${score} out of 100`} style={{ width: 56, height: 56, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 19, color: scoreColor(score), border: `3px solid ${scoreColor(score)}`, background: 'transparent' }}>{score}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ide-text, var(--text))', lineHeight: 1.4 }}>{headline(report)}</div>
              <div style={{ fontSize: 11.5, color: 'var(--ide-text3, var(--text3))', marginTop: 3 }}>
                {report.summary.passed} passed · {report.summary.failed} to fix · {report.summary.warnings} to improve{report.summary.skipped ? ` · ${report.summary.skipped} skipped` : ''}
              </div>
            </div>
          </div>

          {todo.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ide-text3, var(--text3))', textTransform: 'uppercase', letterSpacing: '0.08em' }}>What to do</div>
              {todo.map(s => {
                const fix = fixFor(s);
                return (
                  <div key={s.id} style={{ padding: '10px 12px', borderRadius: 10, border: `1px solid ${s.status === 'fail' ? 'rgba(239,68,68,0.35)' : 'rgba(245,158,11,0.3)'}`, background: 'var(--bg-elevated, var(--bg2))' }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      <span aria-hidden="true" style={{ color: COLOR[s.status], fontWeight: 800, width: 14, textAlign: 'center', flexShrink: 0, lineHeight: '18px' }}>{MARK[s.status]}</span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ide-text, var(--text))', lineHeight: 1.4 }}>{s.title}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--ide-text2, var(--text2))', marginTop: 3, lineHeight: 1.5, wordBreak: 'break-word' }}>{s.detail}</div>
                        {s.fix && <div style={{ fontSize: 12.5, color: 'var(--ide-text2, var(--text2))', marginTop: 4, lineHeight: 1.5 }}>{s.fix}</div>}
                        {fix && (
                          <button type="button" onClick={() => apply(s)}
                            style={{ marginTop: 8, padding: '6px 11px', borderRadius: 7, border: '1px solid var(--brand-border-strong, var(--border))', background: 'transparent', color: 'var(--ide-text, var(--text))', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                            {fix.kind === 'none' ? 'What can I do?' : fix.label}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {hint && <div role="status" style={{ padding: '9px 11px', borderRadius: 8, background: 'rgba(14,165,233,0.1)', color: 'var(--ide-text, var(--text))', fontSize: 12.5, lineHeight: 1.5 }}>{hint}</div>}
            </div>
          )}

          {passed.length > 0 && (
            <div>
              <button type="button" onClick={() => setShowPassed(v => !v)} aria-expanded={showPassed}
                style={{ background: 'none', border: 'none', padding: 0, color: 'var(--ide-text2, var(--text2))', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                {showPassed ? '▾' : '▸'} {passed.length} thing{passed.length === 1 ? '' : 's'} working
              </button>
              {showPassed && (
                <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {passed.map(s => (
                    <li key={s.id} style={{ display: 'flex', gap: 8, fontSize: 12.5, lineHeight: 1.5, color: 'var(--ide-text2, var(--text2))' }}>
                      <span aria-hidden="true" style={{ color: COLOR.pass, fontWeight: 800, width: 14, textAlign: 'center', flexShrink: 0 }}>{MARK.pass}</span>
                      <span><strong style={{ color: 'var(--ide-text, var(--text))', fontWeight: 600 }}>{s.title}.</strong> {s.detail}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {skipped.length > 0 && <div style={{ fontSize: 12, color: 'var(--ide-text3, var(--text3))' }}>{skipped.length} check{skipped.length === 1 ? '' : 's'} skipped because an earlier one did not pass.</div>}

          <button type="button" onClick={copy}
            style={{ alignSelf: 'flex-start', padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border, var(--border))', background: 'transparent', color: 'var(--ide-text2, var(--text2))', fontSize: 12, cursor: 'pointer' }}>
            {copied ? 'Copied' : 'Copy the full report'}
          </button>
        </>
      )}
    </div>
    </>
  );
}
