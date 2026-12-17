'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_HARNESS, HARNESS_KEY, readHarness, type Harness } from '@/lib/harness';

// The person's standing checks, under "My skills". Set once; they apply to every app. Saved on the account itself.
export function MyChecks() {
  const [checks, setChecks] = useState<Harness | null>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');
  const browserTests = process.env.NEXT_PUBLIC_AUTO_CHECK === 'on';

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => { if (data.user) setChecks(readHarness(data.user.user_metadata)); }).catch(() => {});
  }, []);
  if (!checks) return null;

  const change = async (key: keyof Harness, value: boolean) => {
    const next = { ...checks, [key]: value };
    setChecks(next); setStatus('Saving…');
    const { error } = await createClient().auth.updateUser({ data: { [HARNESS_KEY]: next } });
    if (error) { setChecks(checks); setStatus('Could not save that. Nothing changed.'); } else setStatus('Saved for all your projects.');
  };

  const rows: [keyof Harness, string, boolean][] = [
    ['testAfterBuild', 'Test each change on a phone and a desktop, and tell me what broke', browserTests],
    ['blockUnsafe', 'Never publish if strangers could read records or the sign-in is fake', true],
    ['blockBroken', 'Never publish if the app breaks in a test browser', browserTests],
  ];
  const on = rows.filter(([k, , available]) => available && checks[k]).length;
  return (
    <div style={{ flexShrink: 0, borderTop: '1px solid var(--ide-border)', padding: '10px 14px' }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ide-text)', fontSize: 12, fontWeight: 700, textAlign: 'left' }}>
        <span>My standing checks (all projects){on ? ` · ${on} on` : ''}</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rows.map(([key, label, available]) => (
            <label key={key} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, lineHeight: 1.5, color: available ? 'var(--ide-text2)' : 'var(--ide-text3)' }}>
              <input type="checkbox" disabled={!available} checked={available && (checks[key] ?? DEFAULT_HARNESS[key])} onChange={e => change(key, e.target.checked)} />
              <span>{label}{available ? '' : ' (not available yet)'}</span>
            </label>
          ))}
          <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>These are free and never change your code.</div>
          {status && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{status}</div>}
        </div>
      )}
    </div>
  );
}
