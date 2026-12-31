'use client';
// General view's security screen: what is wrong, in plain words, and what to do. Everything the technical screens offer
// is still one press away. (English only for now; translations are switched off in the app.)
import { useMemo, useState, type ReactNode } from 'react';
import { useEditorStore } from '@/store/editor';
import { scanForExposedSecrets } from '@/lib/security-scan';
import { LaunchKitCard } from './LaunchKitCard';
import { dataVerdict, plainFixError, plainName, plainScanError, removeKeyRequest, type ScanReport } from '@/lib/plain-security';
import { TrustLink, TRUST_PAGE_ON } from './TrustLink'

const card = { padding: 12, borderRadius: 10, border: '1px solid var(--ide-border)', fontSize: 13, lineHeight: 1.6, color: 'var(--ide-text)' } as const;
const bad = { ...card, border: '1px solid rgba(239,68,68,0.55)', background: 'rgba(239,68,68,0.08)' } as const;
const quiet = { color: 'var(--ide-text3)', fontSize: 12 } as const;
const main = (enabled: boolean) => ({ padding: '9px 14px', borderRadius: 8, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 13, fontWeight: 700, cursor: enabled ? 'pointer' : 'default', opacity: enabled ? 1 : 0.6, fontFamily: 'inherit' }) as const;

export function PlainSecurity({ projectId, onSwitchToChat, details }: { projectId: string; onSwitchToChat?: () => void; details: ReactNode }) {
  const files = useEditorStore(s => s.files);
  const exposed = useMemo(() => [...new Set(scanForExposedSecrets(files as never).findings.map(f => f.file))], [files]);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [busy, setBusy] = useState<'' | 'check' | 'fix'>('');
  const [problem, setProblem] = useState<{ notConnected: boolean; text: string } | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const call = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/security/rls-scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) });
    return { res, data: await res.json().catch(() => ({})) };
  };
  const check = async () => {
    setBusy('check'); setProblem(null); setReport(null); setAgreed(false);
    try {
      const { res, data } = await call({ action: 'scan' });
      if (res.ok && Array.isArray(data.findings)) setReport(data as ScanReport);
      else setProblem(plainScanError(res.status, String(data.error || '')));
    } catch { setProblem(plainScanError(0, '')); }
    setBusy('');
  };
  const lock = async (tables: string[]) => {
    setBusy('fix'); setProblem(null);
    try {
      const { res, data } = await call({ action: 'apply', tables });
      const failed = !res.ok || (data.applied ?? []).some((a: { ok: boolean }) => !a.ok);
      if (failed) { setProblem({ notConnected: false, text: plainFixError(String(data.error || '')) }); setBusy(''); return; }
      await check();   // checked again, so "fixed" is never claimed without looking
    } catch { setProblem({ notConnected: false, text: plainFixError('') }); setBusy(''); }
  };
  const askToRemove = () => {
    onSwitchToChat?.();
    window.dispatchEvent(new CustomEvent('wyber-request-mobile-view', { detail: 'chat' }));
    // The chat box may only appear once the panel has switched.
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: removeKeyRequest(exposed) })), 150);
  };

  const verdict = report ? dataVerdict(report) : null;

  return (
    <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <LaunchKitCard />
      {exposed.length > 0 && (
        <section role="alert" aria-label="Private key in your app" style={bad}>
          <strong>A private key is written into your app</strong>
          <div style={quiet}>{exposed.slice(0, 4).join(', ')}</div>
          <p style={{ margin: '8px 0' }}>Anyone who sees your app’s code could use it. Publishing is blocked until it is removed.</p>
          <ol style={{ margin: '0 0 10px', paddingLeft: 18, listStyle: 'decimal' }}>
            <li>Go to the company that gave you the key, cancel it and make a new one.</li>
            <li>Ask WyberAi to take the old one out of your app.</li>
          </ol>
          <button type="button" onClick={askToRemove} style={main(true)}>Write the request in chat</button>
          <div style={{ ...quiet, marginTop: 6 }}>Nothing is sent until you press send. Sending it uses credits.</div>
        </section>
      )}

      <section aria-label="Your saved customer data" style={card}>
        <strong>Can strangers see your customers’ information?</strong>
        <p style={{ margin: '6px 0 10px' }}>WyberAi tries to read it the way a stranger would. The check changes nothing.</p>
        <button type="button" onClick={check} disabled={!!busy} style={main(!busy)}>{busy === 'check' ? 'Checking…' : report ? 'Check again' : 'Check now'}</button>
      </section>

      {problem && <div role={problem.notConnected ? 'status' : 'alert'} style={problem.notConnected ? card : bad}>{problem.text}</div>}

      {verdict?.kind === 'problem' && (
        <section role="alert" style={bad}>
          <strong>Yes. This check found information that is not protected:</strong>
          <ul style={{ margin: '6px 0', paddingLeft: 18, listStyle: 'disc' }}>{verdict.names.map(n => <li key={n}>{plainName(n)}</li>)}</ul>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '8px 0 10px' }}>
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} style={{ marginTop: 4 }} />
            <span>I understand that locking it changes who can see and change this information. Parts of my app may stop showing it, so I will try my app afterwards.</span>
          </label>
          <button type="button" disabled={!agreed || !!busy} onClick={() => lock(verdict.names)} style={main(agreed && !busy)}>{busy === 'fix' ? 'Locking…' : 'Lock this information'}</button>
        </section>
      )}
      {verdict?.kind === 'unreachable' && <div role="status" style={card}>The check could not reach your saved information, so it cannot say whether it is protected. Try again in a few minutes.</div>}
      {verdict?.kind === 'nothing-found' && (
        <div role="status" style={card}>
          This check did not find private information that a stranger can read. It does not check everything.
          {verdict.open.length > 0 && <div style={{ marginTop: 6 }}>Anyone can read these. Make sure that is what you want: {verdict.open.map(plainName).join(', ')}.</div>}
        </div>
      )}

      <button type="button" aria-expanded={showDetails} onClick={() => setShowDetails(v => !v)}
        style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit', ...quiet }}>
        {showDetails ? 'Hide technical details' : 'Show technical details'}
      </button>
      {TRUST_PAGE_ON && <div style={{ margin: '0 -14px' }}><TrustLink projectId={projectId} /></div>}
      {showDetails && <div style={{ margin: '0 -16px' }}>{details}</div>}
    </div>
  );
}
