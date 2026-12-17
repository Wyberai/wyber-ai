'use client';
// Safety is never hidden by a view. This appears beside Publish, in both views, only when something needs attention:
// a private key written into the code (publishing is blocked until it is gone), or a saved security check that found a
// serious problem with the database. It shows nothing when it has found nothing, which is not a promise that all is well.
import { useEffect, useMemo, useState } from 'react';
import { scanForExposedSecrets } from '@/lib/security-scan';
import { securityProblems } from '@/lib/security-alert';
import { useT } from '@/lib/i18n/useT';
import { EDITOR_TOPBAR_STRINGS } from '@/lib/i18n/dict/editor-topbar';

export function SecurityAlert({ projectId, files, building, published }: { projectId?: string; files: Record<string, unknown>; building: boolean; published: string | null }) {
  const t = useT(EDITOR_TOPBAR_STRINGS);
  const [open, setOpen] = useState(false);
  const [critical, setCritical] = useState(0);
  // Not re-read while a build is writing files: half-written code would only cause flicker.
  const [settled, setSettled] = useState(files);
  useEffect(() => { if (!building) setSettled(files); }, [files, building]);
  const exposed = useMemo(() => scanForExposedSecrets(settled as never).findings, [settled]);

  useEffect(() => {
    if (!projectId) return;
    let stale = false;
    const read = async () => {
      try {
        const res = await fetch(`/api/security/rls-scan?projectId=${encodeURIComponent(projectId)}`);
        const data = await res.json();
        if (!stale && res.ok) setCritical(Number(data.scans?.[0]?.critical_count) || 0);
      } catch { /* the key check above still works */ }
    };
    void read();
    // The check that runs after publishing finishes a little later.
    const later = published ? window.setTimeout(read, 20000) : 0;
    return () => { stale = true; if (later) window.clearTimeout(later); };
  }, [projectId, published, open]);

  const problems = securityProblems(exposed, critical);
  if (!problems.length) return null;

  const review = () => {
    setOpen(false);
    window.dispatchEvent(new CustomEvent('wyber-request-mobile-view', { detail: 'chat' }));
    window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'security' }));
  };

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      {/* On a phone the top bar has no room for the words: the warning sign stays, and the words are read out and shown on tap. */}
      <style>{`@media (max-width: 640px) { .wy-security-words { display: none } }`}</style>
      <button type="button" aria-haspopup="true" aria-expanded={open} aria-label={t('securityProblem')} title={t('securityProblem')} onClick={() => setOpen(v => !v)}
        style={{ fontSize: 12, fontWeight: 700, padding: '5px 10px', borderRadius: 7, border: '1px solid rgba(239,68,68,0.55)', background: 'rgba(239,68,68,0.14)', color: 'var(--app-bad)', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
        ⚠<span className="wy-security-words"> {t('securityProblem')}</span>
      </button>
      {open && (<>
        <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
        <div role="alert" style={{ position: 'fixed', top: 52, right: 8, zIndex: 41, width: 300, maxWidth: 'calc(100vw - 16px)', boxSizing: 'border-box', background: 'var(--bg-elevated)', border: '1px solid rgba(239,68,68,0.45)', borderRadius: 10, padding: 12, fontSize: 13, lineHeight: 1.5, color: 'var(--ide-text)', boxShadow: '0 8px 24px rgba(0,0,0,0.45)' }}>
          {problems.map(problem => (
            <div key={problem.kind} style={{ marginBottom: 10 }}>
              {problem.kind === 'key' ? t('securityKeyProblem') : t('securityDataProblem')}
              {problem.kind === 'key' && <div style={{ color: 'var(--ide-text3)', fontSize: 12, overflowWrap: 'anywhere' }}>{problem.files.join(', ')}</div>}
            </div>
          ))}
          <button type="button" onClick={review} style={{ padding: '8px 12px', borderRadius: 7, border: 'none', background: 'var(--app-bad)', color: 'var(--app-on-solid)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700 }}>{t('securityReview')}</button>
        </div>
      </>)}
    </div>
  );
}
