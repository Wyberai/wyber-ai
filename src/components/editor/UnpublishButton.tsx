'use client';
import { useState, type CSSProperties } from 'react';
import { useT } from '@/lib/i18n/useT';
import { EDITOR_TOPBAR_STRINGS } from '@/lib/i18n/dict/editor-topbar';
import { COMMON_STRINGS } from '@/lib/i18n/dict/common';

const base: CSSProperties = { padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-sans)', background: 'transparent' };
const quiet: CSSProperties = { ...base, border: '1px solid var(--ide-border)', color: 'var(--ide-text2)' };
const danger: CSSProperties = { ...base, border: '1px solid rgba(239,68,68,0.4)', color: 'var(--app-bad)' };

/** Takes the published page down, after asking once. The project and its code stay. */
export function UnpublishButton({ projectId, disabled, onDone }: { projectId: string; disabled?: boolean; onDone: () => void }) {
  const t = useT(EDITOR_TOPBAR_STRINGS);
  const tc = useT(COMMON_STRINGS);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    setBusy(true); setError('');
    const res = await fetch('/api/publish', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) }).catch(() => null);
    if (res?.ok) { onDone(); return; }
    // The page still counts as published until the server says otherwise.
    setError((await res?.json().catch(() => null))?.error || t('unpublishFailed'));
    setBusy(false);
  };

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} disabled={disabled} style={{ ...quiet, alignSelf: 'flex-start', opacity: disabled ? 0.4 : 1 }}>
        {t('unpublishButton')}
      </button>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: 'var(--ide-text2)' }}>{t('unpublishWarning')}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={run} disabled={busy || disabled} style={{ ...danger, opacity: busy || disabled ? 0.6 : 1 }}>{busy ? t('unpublishing') : t('unpublishConfirm')}</button>
        <button type="button" onClick={() => { setAsking(false); setError(''); }} disabled={busy} style={quiet}>{tc('cancel')}</button>
      </div>
      {error && <span role="alert" style={{ fontSize: 12, color: 'var(--app-bad)' }}>{error}</span>}
    </div>
  );
}
