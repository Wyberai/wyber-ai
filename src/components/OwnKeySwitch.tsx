'use client';
import { useEffect, useState } from 'react';

// One click between "my own AI key" and "WyberAi credits", for anyone who has saved a key. It is always the person's own choice: a key that
// fails or runs dry never moves a build onto credits by itself. Pausing keeps the key saved. Renders nothing when no key is saved (or the
// feature is off), so most people never see it.

export const OWN_KEY_EVENT = 'wyber-own-key-changed';

export function OwnKeySwitch({ className }: { className?: string }) {
  const [state, setState] = useState<{ saved: boolean; paused: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = () => fetch('/api/own-key')
    .then(async r => setState(r.ok ? await r.json().then((j: { saved?: boolean; paused?: boolean }) => ({ saved: !!j.saved, paused: j.paused === true })) : null))
    .catch(() => setState(null));
  useEffect(() => {
    void load();
    const again = () => { void load(); };
    window.addEventListener(OWN_KEY_EVENT, again);
    return () => window.removeEventListener(OWN_KEY_EVENT, again);
  }, []);

  if (!state?.saved) return null;

  const toggle = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/own-key', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paused: !state.paused }) });
      if (!r.ok) { setErr('Could not switch. Nothing changed.'); return; }
      setState({ saved: true, paused: !state.paused });
      // The new state travels with the event, so the price shown beside the button changes at once instead of after another request.
      window.dispatchEvent(new CustomEvent(OWN_KEY_EVENT, { detail: { onOwnKey: state.paused } }));
    } catch { setErr('Network error. Nothing changed.'); }
    finally { setBusy(false); }
  };

  const onKey = !state.paused;
  return (
    <button type="button" onClick={toggle} disabled={busy} className={className}
      title={onKey ? 'Builds use your own AI key and cost no credits. Click to use WyberAi credits instead. Your key stays saved.' : 'Builds use your WyberAi credits. Click to use your own AI key again.'}
      style={{ fontSize: 12, padding: '3px 9px', borderRadius: 6, border: '1px solid rgba(14,165,233,0.4)', background: 'rgba(14,165,233,0.1)', color: 'var(--app-accent)', cursor: busy ? 'wait' : 'pointer', whiteSpace: 'nowrap' }}>
      {err || (onKey ? 'Own key · use credits' : 'Credits · use my key')}
    </button>
  );
}
