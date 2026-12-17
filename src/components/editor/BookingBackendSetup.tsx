'use client';
// The trial setup screen for the booking backend. It shows nothing unless the server says the trial is on.
// The private keys live only in these boxes until they are sent: never in storage, and cleared after a successful setup.
import { useCallback, useEffect, useState } from 'react';
import { BookingScreens } from './BookingScreens';

type Tables = { status: 'none' | 'installed' | 'partial' } | { status: 'taken'; names: string[] };
type Status =
  | { state: 'off' }
  | { state: 'not-connected' }
  | { state: 'no-setup-access'; ref: string }
  | { state: 'ready'; ref: string; tables: Tables; webhookUrl: string };

const EMPTY = { RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', RAZORPAY_WEBHOOK_SECRET: '', RESEND_API_KEY: '', MAIL_FROM: '' };
const FIELDS: { name: keyof typeof EMPTY; label: string; hint: string; secret: boolean; optional?: boolean }[] = [
  { name: 'RAZORPAY_KEY_ID', label: 'Razorpay test key ID', hint: 'Starts with rzp_test_. Live keys are refused during the trial.', secret: false },
  { name: 'RAZORPAY_KEY_SECRET', label: 'Razorpay test key secret', hint: 'From the same test key.', secret: true },
  { name: 'RAZORPAY_WEBHOOK_SECRET', label: 'Webhook secret', hint: 'A long password you make up. You will type the same one into Razorpay.', secret: true },
  { name: 'RESEND_API_KEY', label: 'Resend key for confirmation emails', hint: 'Optional.', secret: true, optional: true },
  { name: 'MAIL_FROM', label: 'Send emails from', hint: 'Optional. An address Resend lets you send from.', secret: false, optional: true },
];

const box = { marginBottom: 16, padding: 14, borderRadius: 10, border: '1px solid var(--sg-line)', fontSize: 12.5, lineHeight: 1.55, color: 'var(--app-text-2)' } as const;
const input = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 7, border: '1px solid color-mix(in srgb, var(--app-text) 14%, transparent)', background: 'var(--app-raised)', color: 'var(--app-text)', fontSize: 13, marginTop: 4 } as const;
const button = (enabled: boolean) => ({ padding: '9px 14px', borderRadius: 8, border: 'none', background: '#3ecf8e', color: '#06281c', fontSize: 13, fontWeight: 700, cursor: enabled ? 'pointer' : 'not-allowed', opacity: enabled ? 1 : 0.5 }) as const;
const faint = { color: 'var(--app-text-3)', fontSize: 12 } as const;

export function BookingBackendSetup({ projectId }: { projectId: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [finished, setFinished] = useState<string[]>([]);
  const [justInstalled, setJustInstalled] = useState(false);
  const [email, setEmail] = useState('');
  const [ownerAdded, setOwnerAdded] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/connectors/supabase/booking-backend?projectId=${encodeURIComponent(projectId)}`);
      const data = await res.json();
      if (res.ok) setStatus(data);
      // Someone who may not use it (not the owner) sees nothing at all.
      else if (res.status !== 401 && res.status !== 404) { setStatus({ state: 'off' }); setProblem(data.error || ''); }
    } catch { /* the rest of the window works without this */ }
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/connectors/supabase/booking-backend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ref: status && 'ref' in status ? status.ref : '', ...body }) });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  };

  const complete = FIELDS.every(f => f.optional || values[f.name].trim());
  const install = async () => {
    setBusy(true); setProblem(''); setFinished([]);
    try {
      const { ok, data } = await post({ action: 'install', secrets: values });
      if (!ok) { setProblem(data.error || 'The setup did not finish.'); setFinished(data.finished || []); return; }
      setValues(EMPTY); setAgreed(false); setJustInstalled(true);
      await load();
    } catch { setProblem('The setup did not finish. Check your connection and try again.'); }
    finally { setBusy(false); }
  };
  const addOwner = async () => {
    setBusy(true); setProblem(''); setOwnerAdded('');
    try {
      const { ok, data } = await post({ action: 'add-owner', email });
      if (!ok) { setProblem(data.error || 'That did not work.'); return; }
      setOwnerAdded(email.trim()); setEmail('');
    } catch { setProblem('That did not work. Check your connection and try again.'); }
    finally { setBusy(false); }
  };

  if (!status || status.state === 'off' || status.state === 'not-connected') return null;
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} style={{ ...box, width: '100%', textAlign: 'left', background: 'none', cursor: 'pointer' }}>
      <strong style={{ color: 'var(--app-text)' }}>Set up a booking backend (trial)</strong>
      <span style={{ display: 'block', ...faint }}>Bookings, test payments and invoices in your own Supabase.</span>
    </button>
  );

  const problemBox = problem && (
    <div role="alert" style={{ color: 'var(--app-bad)', marginTop: 8 }}>
      {problem}
      {finished.length > 0 && <div>Already added before it stopped: {finished.join(', ')}. It is safe to run the setup again.</div>}
    </div>
  );

  return (
    <section aria-label="Booking backend setup" style={box}>
      <strong style={{ color: 'var(--app-text)' }}>Booking backend (trial)</strong>
      {status.state === 'no-setup-access' ? (
        <p style={{ margin: '8px 0 0' }}>This project was connected with its public key only, so WyberAi cannot set anything up in it. To use the trial, disconnect, then choose “Connect with Supabase”.</p>
      ) : (<>
        <p style={{ margin: '6px 0 0' }}>Project: <code>{status.ref}</code></p>
        <p style={{ margin: '6px 0' }}><strong>Setting up the database does not change your app.</strong> After it, you can add booking screens that use it.</p>

        {status.tables.status === 'taken' ? (
          <p role="alert" style={{ color: 'var(--app-bad)' }}>This database already has its own tables named {status.tables.names.join(', ')}. Nothing will be changed. Use an empty Supabase project.</p>
        ) : (<>
          {status.tables.status === 'installed' && (
            <div style={{ margin: '8px 0' }}>
              <div role="status" style={{ color: 'var(--app-ok)' }}>{justInstalled ? 'Setup finished: tables, private keys and two payment functions.' : 'The booking tables are in this database. This does not show whether the keys and payment functions are in place.'}</div>
              <p style={{ margin: '8px 0 4px' }}>In Razorpay, in <strong>Test mode</strong>, add a webhook with this address, your webhook secret and the event <code>order.paid</code>:</p>
              <code style={{ display: 'block', wordBreak: 'break-all', background: 'var(--app-raised)', padding: 8, borderRadius: 6 }}>{status.webhookUrl}</code>
              <label style={{ display: 'block', marginTop: 12 }}>Who runs the business?
                <span style={{ display: 'block', ...faint }}>The email of an account that has already signed up in your Supabase project. That person can see all bookings and manage services.</span>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" style={input} />
              </label>
              <button type="button" onClick={addOwner} disabled={busy || !email.trim()} style={{ ...button(!busy && !!email.trim()), marginTop: 8 }}>Make this person the business owner</button>
              {ownerAdded && <div role="status" style={{ color: 'var(--app-ok)', marginTop: 6 }}>{ownerAdded} can now manage the business.</div>}
            </div>
          )}
          {status.tables.status === 'installed' && <BookingScreens projectId={projectId} />}
          <details open={status.tables.status !== 'installed'} style={{ marginTop: 8 }}>
            <summary style={{ cursor: 'pointer' }}>{status.tables.status === 'installed' ? 'Run the setup again (replaces the keys and functions)' : status.tables.status === 'partial' ? 'Finish the setup' : 'Set it up'}</summary>
            <p style={{ ...faint, margin: '8px 0' }}>Your keys are saved as secrets in your Supabase project. WyberAi passes them on and does not keep them.</p>
            {FIELDS.map(f => (
              <label key={f.name} style={{ display: 'block', marginBottom: 10 }}>{f.label}
                <span style={{ display: 'block', ...faint }}>{f.hint}</span>
                <input type={f.secret ? 'password' : 'text'} value={values[f.name]} onChange={e => setValues(v => ({ ...v, [f.name]: e.target.value }))}
                  autoComplete={f.secret ? 'new-password' : 'off'} spellCheck={false} style={input} />
              </label>
            ))}
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '6px 0 10px' }}>
              <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} style={{ marginTop: 3 }} />
              <span>Add 5 tables with access rules, save these keys, and install 2 payment functions (replacing functions with the same names) in <code>{status.ref}</code>.</span>
            </label>
            <button type="button" onClick={install} disabled={busy || !agreed || !complete} style={button(!busy && agreed && complete)}>{busy ? 'Setting up…' : 'Set up booking backend'}</button>
          </details>
        </>)}
      </>)}
      {problemBox}
    </section>
  );
}
