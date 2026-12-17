'use client';
import { useEffect, useState } from 'react';

// The owner's switch for the assistant that answers visitors on the published site. It appears only when the platform has the assistant
// turned on, so nobody is shown a feature that cannot start. Off until the owner turns it on; every message uses an AI model, so there is a daily limit.

interface Settings { enabled: boolean; dailyTurns: number; greeting: string }
interface Usage { replies: number; today: { replies: number }; requestsSent: number }
const LIMITS = [25, 50, 100, 200];

export function SiteAssistantSwitch({ projectId }: { projectId: string }) {
  const [available, setAvailable] = useState(false);
  const [s, setS] = useState<Settings | null>(null);
  const [paid, setPaid] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!projectId) return;
    let live = true;
    fetch(`/api/site-concierge-settings?projectId=${encodeURIComponent(projectId)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (live && j) { setAvailable(!!j.available); setPaid(!!j.paid); setS(j.settings); setUsage(j.usage ?? null); } })
      .catch(() => {});
    return () => { live = false; };
  }, [projectId]);

  const save = async (patch: Partial<Settings>) => {
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/site-concierge-settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...patch }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setError(j.error || 'It could not be saved.'); else { setS(j.settings); setUsage(j.usage ?? null); }
    } catch { setError('It could not be saved. Check your connection.'); }
    setBusy(false);
  };

  if (!available || !s) return null;
  if (!paid) return (
    <div style={{ margin: '0 16px 14px', padding: '12px 14px', borderRadius: 12, border: '1px solid var(--ide-border, var(--border))', background: 'var(--bg-elevated, var(--bg2))', fontSize: 12.5, lineHeight: 1.5, color: 'var(--ide-text2, var(--text2))' }}>
      <strong style={{ color: 'var(--ide-text, var(--text))' }}>Answer visitors on my site.</strong> An assistant that answers questions on your published site is part of the paid plans.
    </div>
  );
  return (
    <div style={{ margin: '0 16px 14px', padding: '12px 14px', borderRadius: 12, border: '1px solid var(--ide-border, var(--border))', background: 'var(--bg-elevated, var(--bg2))' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ide-text, var(--text))' }}>Answer visitors on my site</div>
          <div style={{ fontSize: 12.5, color: 'var(--ide-text2, var(--text2))', lineHeight: 1.5, marginTop: 3 }}>
            An assistant answers questions from what your site says and can pass a request to you, only after the visitor presses Send. It never confirms a booking or a price.
          </div>
        </div>
        <button type="button" role="switch" aria-checked={s.enabled} aria-label="Answer visitors on my site" disabled={busy} onClick={() => save({ enabled: !s.enabled })}
          style={{ width: 40, height: 22, borderRadius: 999, border: 'none', background: s.enabled ? 'var(--brand-accent, #0EA5E9)' : 'var(--ide-border, #444)', position: 'relative', cursor: busy ? 'wait' : 'pointer', flexShrink: 0 }}>
          <span style={{ position: 'absolute', top: 3, left: s.enabled ? 21 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.15s' }} />
        </button>
      </div>
      {s.enabled && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12.5, color: 'var(--ide-text2, var(--text2))' }}>
          Most replies a day
          <select value={LIMITS.includes(s.dailyTurns) ? s.dailyTurns : 150} disabled={busy} onChange={e => save({ dailyTurns: Number(e.target.value) })}
            style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--ide-border, var(--border))', background: 'var(--bg-elevated, var(--bg2))', color: 'var(--ide-text, var(--text))', fontSize: 12.5 }}>
            {LIMITS.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      )}
      {s.enabled && usage && <div style={{ fontSize: 12.5, color: 'var(--ide-text2, var(--text2))', marginTop: 8 }}>Replies today: {usage.today.replies} of {s.dailyTurns}. This month: {usage.replies}. Requests sent to you: {usage.requestsSent}.</div>}
      {s.enabled && <div style={{ fontSize: 12, color: 'var(--ide-text3, var(--text3))', marginTop: 8 }}>For requests to reach you, choose where they go first (Business plugins under the message box). The assistant uses your published site, so publish after any change.</div>}
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 12.5, color: '#EF4444' }}>{error}</div>}
    </div>
  );
}
