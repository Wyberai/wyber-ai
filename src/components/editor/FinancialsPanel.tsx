'use client';
// Money: what came in, what did not, and what is coming, from the project's own checkout and from the Stripe or Razorpay account the person
// connects (a phone app connects RevenueCat instead). Read only: nothing here moves money. Same in the simple and developer views.
import { useCallback, useEffect, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { isPhoneProject } from '@/lib/is-phone-project';
import { kindOf } from '@/lib/readiness';
import { fmt } from '@/lib/financials/format';
import type { FinSummary } from '@/lib/financials/summary';

interface Source { id: string; label: string; connected: boolean }
interface ProviderInfo { id: string; label: string; keyHint: string; secretHint: string | null; help: string }
interface Metric { id: string; label: string; value: number; unit: string }
interface Result { sources: Source[]; providers: ProviderInfo[]; source: string; summary?: FinSummary; metrics?: Metric[]; error?: string; notConnected?: boolean; empty?: boolean }

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const;
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const;
const field = { width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' } as const;
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const;
const RANGES = [{ label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }];

function Card({ label, value, change, hint }: { label: string; value: string; change?: number | null; hint?: string }) {
  return (
    <div style={{ ...box, marginBottom: 0, flex: '1 1 130px' }}>
      <div style={note}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800 }}>{value}</div>
      {change != null && <div style={{ ...note, color: change > 0 ? 'var(--app-ok)' : change < 0 ? 'var(--app-bad)' : undefined }}>{change > 0 ? '▲' : change < 0 ? '▼' : '•'} {Math.abs(change)}% vs the period before</div>}
      {hint && <div style={note}>{hint}</div>}
    </div>
  );
}

export function FinancialsPanel({ projectId }: { projectId: string }) {
  const { files, project } = useEditorStore();
  const kind = kindOf(project?.project_type, isPhoneProject(project, files as never));
  const [days, setDays] = useState(30);
  const [source, setSource] = useState<string>('');
  const [data, setData] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState('');
  const [form, setForm] = useState({ key: '', secret: '' });
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (s: string, d: number) => {
    setLoading(true);
    const q = new URLSearchParams({ projectId, days: String(d) }); if (s) q.set('source', s);
    const res = await fetch(`/api/financials?${q}`).catch(() => null);
    const j = ((await res?.json().catch(() => null)) ?? {}) as Result & { error?: string };
    setLoading(false);
    if (!res?.ok) { setData(null); setMessage({ bad: true, text: j.error ?? 'Could not load.' }); return; }
    setData(j); setSource(j.source);
  }, [projectId]);
  useEffect(() => { void load(kind === 'mobile' ? 'revenuecat' : source, days); }, [days]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(kind === 'mobile' ? 'revenuecat' : '', days); }, [projectId, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async (provider: string) => {
    setBusy(true); setMessage(null);
    const res = await fetch('/api/financials', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'connect', provider, key: form.key.trim(), secret: form.secret.trim() }) }).catch(() => null);
    const j = ((await res?.json().catch(() => null)) ?? {}) as { error?: string };
    setBusy(false);
    if (!res?.ok) { setMessage({ bad: true, text: j.error ?? 'Could not save the key.' }); return; }
    setForm({ key: '', secret: '' }); setConnecting('');
    await load(provider, days);
  };
  const disconnect = async (provider: string) => {
    setBusy(true);
    await fetch('/api/financials', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'disconnect', provider }) }).catch(() => null);
    setBusy(false);
    await load(kind === 'mobile' ? 'revenuecat' : 'platform', days);
  };

  const shownSources = (data?.sources ?? []).filter(s => (kind === 'mobile' ? s.id === 'revenuecat' : s.id !== 'revenuecat'));
  const s = data?.summary;
  const main = s?.currencies[0];
  const providerFor = (id: string) => data?.providers.find(p => p.id === id);
  const connectBox = (id: string) => {
    const p = providerFor(id); if (!p) return null;
    return (
      <div style={box}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Connect {p.label}</div>
        <div style={{ ...note, marginBottom: 8 }}>{p.help}</div>
        <div style={{ display: 'grid', gap: 6 }}>
          <input type="password" autoComplete="off" value={form.key} onChange={e => setForm(f => ({ ...f, key: e.target.value }))} placeholder={p.keyHint} aria-label={`${p.label} key`} style={field} />
          {p.secretHint && <input type={id === 'revenuecat' ? 'text' : 'password'} autoComplete="off" value={form.secret} onChange={e => setForm(f => ({ ...f, secret: e.target.value }))} placeholder={p.secretHint} aria-label={p.secretHint} style={field} />}
          <div style={note}>Kept encrypted and only ever sent to {p.label}. We make read requests only, and never show the key again.</div>
          <button type="button" style={small} disabled={busy || form.key.trim().length < 8} onClick={() => connect(id)}>{busy ? 'Checking…' : 'Save key'}</button>
        </div>
      </div>
    );
  };

  return (
    <div style={{ padding: '10px 14px 14px', fontSize: 13, color: 'var(--ide-text)' }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {shownSources.map(src => <button key={src.id} type="button" aria-pressed={source === src.id} style={{ ...small, borderColor: source === src.id ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)', opacity: src.connected ? 1 : 0.75 }} onClick={() => { setSource(src.id); setMessage(null); void load(src.id, days); }}>{src.label}{src.connected && src.id !== 'platform' ? ' ✓' : ''}</button>)}
      </div>
      {kind !== 'mobile' && <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>{RANGES.map(r => <button key={r.days} type="button" aria-pressed={days === r.days} style={{ ...small, borderColor: days === r.days ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)' }} onClick={() => setDays(r.days)}>{r.label}</button>)}</div>}
      {message && <div role="status" style={{ ...note, color: message.bad ? 'var(--app-bad)' : 'var(--ide-text2)', marginBottom: 8 }}>{message.text}</div>}
      {loading && <div style={note}>Loading…</div>}
      {data?.error && <div style={{ ...box, ...note, color: 'var(--app-bad)' }}>{data.error}</div>}

      {data?.notConnected && connectBox(source)}

      {data && source === 'platform' && data.empty && (
        <div style={box}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>No sales through WyberAi checkout yet</div>
          <div style={note}>{kind === 'website' ? 'A website can take payments with a pay button: open Marketing, then Grow, to add UPI and WhatsApp buttons, or set up checkout under Take payments.' : 'When a published app sells something through WyberAi checkout, each payment shows up here. Already take payments with Stripe or Razorpay? Connect that account above to see them.'}</div>
        </div>
      )}

      {data?.metrics && (
        <>
          {data.metrics.length === 0 && !data.error && <div style={{ ...box, ...note }}>No figures came back from RevenueCat yet.</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            {data.metrics.map(m => <Card key={m.id} label={m.label} value={m.unit === '$' || m.unit === 'USD' ? `$${m.value.toLocaleString()}` : `${m.value.toLocaleString()}${m.unit && m.unit !== '#' ? ` ${m.unit}` : ''}`} />)}
          </div>
          <div style={{ ...note, marginBottom: 10 }}>These are RevenueCat&apos;s own figures for your project. Store payouts, tax and fees are in Google Play Console and App Store Connect.</div>
          {source === 'revenuecat' && data.sources.find(x => x.id === 'revenuecat')?.connected && <button type="button" style={small} disabled={busy} onClick={() => disconnect('revenuecat')}>Disconnect RevenueCat</button>}
        </>
      )}

      {s && !data?.error && (main || s.counts.failed + s.counts.pending + s.counts.unconfirmed > 0) && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <Card label="Money in" value={main ? fmt(main.revenue, main.currency) : '0'} change={s.change.revenue} hint={main && main.refunded ? `after ${fmt(main.refunded, main.currency)} given back` : undefined} />
            <Card label="Payments" value={String(s.counts.paid)} change={s.change.paid} hint={main && main.average ? `${fmt(main.average, main.currency)} on average` : undefined} />
            {s.successRate != null && <Card label="Went through" value={`${s.successRate}%`} hint="of payments tried" />}
            {s.refundRate != null && <Card label="Given back" value={`${s.refundRate}%`} hint={`${s.counts.refunded} payment${s.counts.refunded === 1 ? '' : 's'}`} />}
          </div>
          {s.currencies.length > 1 && <div style={{ ...note, marginBottom: 10 }}>Other currencies: {s.currencies.slice(1).map(c => fmt(c.revenue, c.currency)).join(', ')}</div>}

          {s.daily.length > 0 && (
            <div style={box}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Each day</div>
              <div role="img" aria-label="Money in by day" style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 60 }}>
                {s.daily.map(d => <div key={d.date} title={`${d.date}: ${main ? fmt(d.revenue, main.currency) : d.revenue}`} style={{ flex: 1, height: `${Math.max(4, (d.revenue / Math.max(1, ...s.daily.map(x => x.revenue))) * 100)}%`, background: d.revenue ? 'var(--brand-accent, var(--app-accent))' : 'var(--ide-border)', borderRadius: 2 }} />)}
              </div>
            </div>
          )}

          <div style={box}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>What happened to each payment</div>
            {([['Paid', s.counts.paid, ''], ['Did not go through', s.counts.failed, 'Declined, or the customer gave up.'], ['Given back', s.counts.refunded, 'Refunded in full or in part.'], ['Started, not finished', s.counts.pending, 'Checkout opened but not completed.'], ['Disputed', s.counts.disputed, 'The customer asked their bank to reverse it. Not counted as money in.'], ['Did not match the price', s.counts.unconfirmed, 'Paid, but not the amount asked. Check it by hand; it is not counted as money in.']] as const).filter(([, n]) => n > 0).map(([label, n, hint]) => (
              <div key={label} style={{ marginBottom: 4 }}><div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{label}</span><strong>{n}</strong></div>{hint && <div style={note}>{hint}</div>}</div>
            ))}
          </div>

          {s.failures.length > 0 && <div style={box}><div style={{ fontWeight: 600, marginBottom: 6 }}>Why payments did not go through</div>{s.failures.map(f => <div key={f.label} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}><span>{f.label}</span><span style={note}>{f.count}</span></div>)}</div>}
          {s.methods.length > 0 && <div style={box}><div style={{ fontWeight: 600, marginBottom: 6 }}>How people paid</div>{s.methods.map(f => <div key={f.label} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}><span style={{ textTransform: 'capitalize' }}>{f.label}</span><span style={note}>{f.count}</span></div>)}</div>}

          {(s.subs.active + s.subs.pastDue + s.subs.cancelled > 0) && (
            <div style={box}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Subscriptions</div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <div><div style={{ fontSize: 18, fontWeight: 800 }}>{s.subs.active}</div><div style={note}>active</div></div>
                <div><div style={{ fontSize: 18, fontWeight: 800, color: s.subs.pastDue ? 'var(--app-warn)' : undefined }}>{s.subs.pastDue}</div><div style={note}>behind on payment</div></div>
                <div><div style={{ fontSize: 18, fontWeight: 800 }}>{s.subs.cancelled}</div><div style={note}>cancelled in this period</div></div>
                {s.subs.churn != null && <div><div style={{ fontSize: 18, fontWeight: 800 }}>{s.subs.churn}%</div><div style={note}>lost</div></div>}
              </div>
              {s.subs.mrr.length > 0 && s.subs.mrrKnown && <div style={{ ...note, marginTop: 6 }}>Brings in about {s.subs.mrr.map(m => fmt(m.amount, m.currency)).join(' + ')} a month.</div>}
            </div>
          )}
          {s.truncated && <div style={note}>This range has more payments than can be shown here; the numbers are for the most recent ones.</div>}
          <div style={{ ...note, marginTop: 6 }}>These are the figures your payment account reports. Provider fees, tax and payouts to your bank are not subtracted.</div>
        </>
      )}

      {kind !== 'mobile' && data && !loading && (
        <div style={{ marginTop: 12 }}>
          {['stripe', 'razorpay'].map(id => {
            const src = data.sources.find(x => x.id === id);
            return src?.connected
              ? <button key={id} type="button" style={{ ...small, marginRight: 6 }} disabled={busy} onClick={() => disconnect(id)}>Disconnect {src.label}</button>
              : <button key={id} type="button" style={{ ...small, marginRight: 6 }} onClick={() => { setConnecting(connecting === id ? '' : id); setForm({ key: '', secret: '' }); setMessage(null); }}>Connect {src?.label}</button>;
          })}
          {connecting && !data.notConnected && connectBox(connecting)}
        </div>
      )}
      {kind === 'mobile' && data?.notConnected === undefined && data && !data.sources.find(x => x.id === 'revenuecat')?.connected && connectBox('revenuecat')}
    </div>
  );
}
