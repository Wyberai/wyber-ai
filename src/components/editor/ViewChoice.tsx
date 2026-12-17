'use client';
import { useState } from 'react';
import { chooseViewForAccount, useViewMode } from '@/lib/view-mode';

/** For the few places that explain something is only in Developer mode. Opens Settings without leaving the editor. */
export function DeveloperModeLink({ what }: { what: string }) {
  return (
    <a href="/settings?tab=profile" target="_blank" rel="noopener noreferrer"
      style={{ fontSize: 12, color: 'var(--ide-text3)', textDecoration: 'underline' }}>
      Developer mode is in Settings ({what})
    </a>
  );
}

/** The switch itself, shown in Settings. */
export function DeveloperModeSetting() {
  const { developer, chosen } = useViewMode();
  const [problem, setProblem] = useState('');
  const toggle = async () => {
    setProblem('');
    if (!(await chooseViewForAccount(developer ? 'simple' : 'developer'))) setProblem('Changed on this device, but not saved to your account. Please try again.');
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
      <div>
        <div id="developer-mode-label" style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>Developer mode</div>
        <div style={{ fontSize: 12, color: 'var(--app-text-3)', lineHeight: 1.5 }}>Shows code, GitHub, databases, connected services and keys. Turning it off hides them and changes nothing in your projects.</div>
        {problem && <div role="alert" style={{ fontSize: 12, color: 'var(--app-bad)', marginTop: 6 }}>{problem}</div>}
      </div>
      <button type="button" role="switch" aria-checked={developer} aria-labelledby="developer-mode-label" disabled={chosen === 'unknown'} onClick={toggle}
        style={{ flexShrink: 0, width: 46, height: 26, borderRadius: 999, border: '1px solid rgba(255,255,255,0.18)', background: developer ? 'var(--app-accent)' : 'rgba(255,255,255,0.08)', position: 'relative', cursor: 'pointer', padding: 0 }}>
        <span aria-hidden="true" style={{ position: 'absolute', top: 2, left: developer ? 22 : 2, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
      </button>
    </div>
  );
}
