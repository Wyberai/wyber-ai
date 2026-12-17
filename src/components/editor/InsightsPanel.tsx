'use client';
// Insights: what visitors do, not only that they came. Three parts: Overview (our own numbers: where from, on what, what they do, how fast),
// Visitors (the daily chart and top pages), and Google Analytics (put the tag in, read the numbers in Google).
// A phone app has no web visitors to count, so it gets what applies to it. Works the same in the simple and developer views.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { persistProjectFiles } from '@/lib/persist-project';
import { isPhoneProject } from '@/lib/is-phone-project';
import { kindOf } from '@/lib/readiness';
import { plural } from '@/lib/plural';
import { readings } from '@/lib/insights/readings';
import { speedWord, type Count, type Delta, type Summary } from '@/lib/insights/summary';
import { canInstallGa4, installGa4, isMeasurementId, readGa4Id, removeGa4 } from '@/lib/ga4';
import { AnalyticsPanel } from './AnalyticsPanel';
import { CrashReportsCard } from './CrashReportsCard';
import { GA4_STEPS, ReportAnalyzer } from './ReportAnalyzer';
import { ProblemsList } from './ProblemsList';

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const;
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const;
const field = { width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' } as const;
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const;
const RANGES = [{ label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }];

function Card({ label, value, delta, hint }: { label: string; value: string; delta?: Delta; hint?: string }) {
  const up = delta?.change != null && delta.change > 0, down = delta?.change != null && delta.change < 0;
  return (
    <div style={{ ...box, marginBottom: 0, flex: '1 1 120px' }}>
      <div style={note}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800 }}>{value}</div>
      {delta && delta.change != null && <div style={{ ...note, color: up ? 'var(--app-ok)' : down ? 'var(--app-bad)' : undefined }}>{up ? '▲' : down ? '▼' : '•'} {Math.abs(delta.change)}% vs the period before</div>}
      {hint && <div style={note}>{hint}</div>}
    </div>
  );
}

function Bars({ title, rows, empty, total }: { title: string; rows: Count[]; empty?: string; total?: number }) {
  const max = Math.max(1, ...rows.map(r => r.count));
  const sum = total ?? rows.reduce((n, r) => n + r.count, 0);
  return (
    <div style={box}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{title}</div>
      {rows.length === 0 ? <div style={note}>{empty ?? 'Nothing yet.'}</div> : rows.map(r => (
        <div key={r.label} style={{ marginBottom: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span>{r.label}</span><span style={note}>{r.count}{sum ? ` · ${Math.round((r.count / sum) * 100)}%` : ''}</span></div>
          <div style={{ height: 5, borderRadius: 3, background: 'var(--ide-border)' }}><div style={{ height: 5, borderRadius: 3, width: `${(r.count / max) * 100}%`, background: 'var(--brand-accent, var(--app-accent))' }} /></div>
        </div>
      ))}
    </div>
  );
}

function Overview({ projectId, kind }: { projectId: string; kind: 'website' | 'app' | 'saas' }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<{ summary: Summary; eventsAvailable: boolean; truncated: boolean } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setData(null); setError('');
    fetch(`/api/analytics/overview?projectId=${encodeURIComponent(projectId)}&days=${days}`).then(async r => { const j = await r.json().catch(() => ({})); if (!live) return; if (!r.ok) setError(j.error || 'Could not load.'); else setData(j); }).catch(() => live && setError('Could not reach the server.'));
    return () => { live = false; };
  }, [projectId, days]);

  const s = data?.summary;
  const local = useMemo(() => {
    if (!s) return [];
    const off = -new Date().getTimezoneOffset() / 60;
    const shifted = Array.from({ length: 24 }, (_, h) => s.hours[(((h - Math.round(off)) % 24) + 24) % 24]);
    return shifted;
  }, [s]);
  const hint = useMemo(() => (s ? readings(s, kind) : []), [s, kind]);

  return (
    <div style={{ padding: '10px 14px 14px' }}>
      <ProblemsList projectId={projectId} />
      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {RANGES.map(r => <button key={r.days} type="button" aria-pressed={days === r.days} style={{ ...small, borderColor: days === r.days ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)' }} onClick={() => setDays(r.days)}>{r.label}</button>)}
      </div>
      {error && <div style={{ ...note, color: 'var(--app-bad)' }}>{error}</div>}
      {!data && !error && <div style={note}>Loading…</div>}
      {s && s.sessions.value === 0 && (
        <div style={box}><div style={{ fontWeight: 600, marginBottom: 4 }}>No visits yet</div><div style={note}>Publish your {kind === 'website' ? 'site' : 'app'} and share the link. Visits appear here a few seconds after someone opens it. Pages published before this update need to be published once more to report what people do.</div></div>
      )}
      {s && s.sessions.value > 0 && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <Card label="Visits" value={String(s.sessions.value)} delta={s.sessions} />
            <Card label="Page loads" value={String(s.views.value)} delta={s.views} hint={s.pagesPerSession ? `${s.pagesPerSession} per visit` : undefined} />
            {s.hasEvents && s.engaged != null && <Card label="Did something" value={`${s.engaged}%`} hint="tapped, sent a form or read to the end" />}
            {s.bounceRate != null && <Card label="Left at once" value={`${s.bounceRate}%`} />}
            {s.avgSeconds != null && <Card label="Time on the page" value={s.avgSeconds >= 60 ? `${Math.floor(s.avgSeconds / 60)}m ${s.avgSeconds % 60}s` : `${s.avgSeconds}s`} />}
          </div>
          {hint.length > 0 && <div style={{ ...box, background: 'rgba(14,165,233,0.06)' }}><div style={{ fontWeight: 600, marginBottom: 4 }}>What this suggests</div><ul style={{ margin: 0, paddingLeft: 16, ...note }}>{hint.map(h => <li key={h}>{h}</li>)}</ul></div>}

          <Bars title="Where people come from" rows={s.sources} />
          {s.hasEvents && (
            <>
              <div style={{ fontWeight: 700, margin: '4px 0 6px' }}>What people do</div>
              {kind === 'website' && <Bars title="Contact taps" total={s.sessions.value} rows={[{ label: 'WhatsApp', count: s.contact.whatsapp }, { label: 'Call', count: s.contact.call }, { label: 'Email', count: s.contact.email }, { label: 'Pay (UPI)', count: s.contact.upi }].filter(r => r.count > 0)} empty="Nobody has tapped call, WhatsApp, email or pay yet." />}
              <Bars title={kind === 'website' ? 'Other buttons and links' : 'What they press'} rows={s.clicks} empty="No taps recorded yet." />
              {kind !== 'website' && <Bars title="Contact taps" total={s.sessions.value} rows={[{ label: 'WhatsApp', count: s.contact.whatsapp }, { label: 'Call', count: s.contact.call }, { label: 'Email', count: s.contact.email }, { label: 'Pay (UPI)', count: s.contact.upi }].filter(r => r.count > 0)} />}
              <div style={box}><div style={{ fontWeight: 600 }}>Forms sent: {s.forms}</div></div>
              <div style={box}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>How far down they read</div>
                {s.scroll.map(d => (
                  <div key={d.depth} style={{ marginBottom: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span>{d.depth === 100 ? 'To the end' : `${d.depth}% down`}</span><span style={note}>{d.share}% of visits</span></div>
                    <div style={{ height: 5, borderRadius: 3, background: 'var(--ide-border)' }}><div style={{ height: 5, borderRadius: 3, width: `${d.share}%`, background: 'var(--app-ok)' }} /></div>
                  </div>
                ))}
              </div>
              {s.vitals.lcpMs != null && (
                <div style={box}>
                  <div style={{ fontWeight: 600 }}>Speed: {speedWord(s.vitals.lcpMs)}</div>
                  <div style={note}>The main content shows in about {(s.vitals.lcpMs / 1000).toFixed(1)} seconds{s.vitals.cls != null ? `, and the page ${s.vitals.cls <= 0.1 ? 'stays steady' : 'shifts around'} while loading` : ''} (from {plural(s.vitals.samples, 'visit')}).</div>
                </div>
              )}
            </>
          )}
          {!s.hasEvents && <div style={{ ...box, ...note }}>{data?.eventsAvailable ? 'Taps, scrolling and speed appear after you publish again and people visit.' : 'Taps, scrolling and speed are not switched on yet.'}</div>}

          <Bars title="Devices" rows={s.devices} />
          <Bars title="Browsers" rows={s.browsers} />
          <Bars title="Countries" rows={s.countries} empty="Countries show for visits after the next publish." />
          <div style={box}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Busiest hours (your time)</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 54 }} role="img" aria-label="Visits by hour of the day">
              {local.map((n, h) => <div key={h} title={`${h}:00, ${plural(n, 'visit')}`} style={{ flex: 1, height: `${Math.max(4, (n / Math.max(1, ...local)) * 100)}%`, background: n ? 'var(--brand-accent, var(--app-accent))' : 'var(--ide-border)', borderRadius: 2 }} />)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', ...note }}><span>12 am</span><span>6 am</span><span>12 pm</span><span>6 pm</span></div>
          </div>
          {data?.truncated && <div style={note}>This range has more visits than can be shown here; the numbers are for the most recent ones.</div>}
        </>
      )}
    </div>
  );
}

function GoogleAnalytics({ projectId }: { projectId: string }) {
  const { files, setFiles, project } = useEditorStore();
  const map = files as Record<string, unknown>;
  const current = readGa4Id(map);
  const [id, setId] = useState(current ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const can = canInstallGa4(map);
  const save = useCallback(async (next: Record<string, unknown>, text: string) => {
    setBusy(true); setMessage(null);
    try {
      setFiles(next as typeof files);
      const ok = project?.id ? await persistProjectFiles(project.id, next, project.userId) : true;
      setMessage(ok ? { bad: false, text } : { bad: true, text: 'It was added here but could not be saved. Try again.' });
    } catch (e) { setMessage({ bad: true, text: e instanceof Error ? e.message : 'That did not work.' }); }
    finally { setBusy(false); }
  }, [files, project, setFiles]);

  return (
    <div style={{ padding: '10px 14px 14px', fontSize: 13, color: 'var(--ide-text)' }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }}>Google Analytics</div>
      <div style={{ ...note, marginBottom: 10 }}>Google keeps these numbers in your own Google account. Add the tag here, then read the reports at analytics.google.com. It is free.</div>
      <ol style={{ margin: '0 0 10px', paddingLeft: 18, ...note }}>
        <li>Go to analytics.google.com and sign in with your Google account.</li>
        <li>Press Admin, then Create, then Property. Give it your business name, your time zone and your currency.</li>
        <li>Choose Web, enter your site address, and press Create stream.</li>
        <li>Copy the Measurement ID that starts with G- and paste it below.</li>
        <li>Publish again. The first numbers can take a day to appear in Google. Realtime shows a visit at once.</li>
      </ol>
      <div style={box}>
        <input value={id} onChange={e => setId(e.target.value.trim().toUpperCase())} placeholder="G-XXXXXXXXXX" aria-label="Measurement ID" style={field} />
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" style={{ ...small, background: 'var(--accent, var(--app-accent))', borderColor: 'var(--accent, var(--app-accent))', color: 'var(--app-text)' }} disabled={busy || !can || !isMeasurementId(id)} onClick={() => save(installGa4(map, id), current ? 'Updated. Publish again for it to take effect.' : 'Added to your project. Publish again for it to take effect.')}>{current ? 'Update the ID' : 'Add to my project'}</button>
          {current && <button type="button" style={small} disabled={busy} onClick={() => save(removeGa4(map), 'Removed from your project.')}>Remove</button>}
        </div>
        {current && <div style={{ ...note, marginTop: 6 }}>Installed with {current}.</div>}
        {!can && <div style={{ ...note, marginTop: 6 }}>This project has no start file to add it to yet.</div>}
        {message && <div role="status" style={{ ...note, marginTop: 6, color: message.bad ? 'var(--app-bad)' : 'var(--ide-text2)' }}>{message.text}</div>}
      </div>
      <div style={{ ...box, background: 'rgba(245,166,35,0.07)' }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Two things to know</div>
        <ul style={{ margin: 0, paddingLeft: 16, ...note }}>
          <li>Google Analytics works when your {`app`} runs on its own address (your own domain or your own hosting). On the shared wyberai.com address it cannot keep its cookie, so use the Overview tab there.</li>
          <li>Google Analytics uses cookies. Mention it in your privacy page, and ask visitors where the law says you must.</li>
        </ul>
      </div>
      <ReportAnalyzer projectId={projectId} kind="ga4" title="Read your Google Analytics report" intro="Google keeps the numbers in your account, so you download a report and add it here. We read it and tell you what to do next. Nothing is connected to us." steps={GA4_STEPS} />
      <div style={{ ...note }}>Your hosting (Vercel, Netlify and others) shows its own traffic in its own dashboard: download a report from there the same way and add it here.</div>
    </div>
  );
}

export function InsightsPanel({ projectId }: { projectId: string }) {
  const { files, project } = useEditorStore();
  const kind = kindOf(project?.project_type, isPhoneProject(project, files as never));
  const [tab, setTab] = useState<'overview' | 'visitors' | 'google'>('overview');
  const pill = (on: boolean) => ({ ...small, flex: 1, borderColor: on ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)', background: on ? 'rgba(14,165,233,0.12)' : 'none' }) as const;

  if (kind === 'mobile') {
    return (
      <div style={{ padding: 14, fontSize: 13, color: 'var(--ide-text)' }}>
        <div style={{ fontWeight: 700, marginBottom: 2 }}>Insights for a phone app</div>
        <div style={{ ...note, marginBottom: 10 }}>A phone app has no web page, so visits are counted as app openings. What you can see:</div>
        <CrashReportsCard projectId={projectId} mobile />
        <div style={{ fontWeight: 700, margin: '4px 0 2px' }}>App openings</div>
        <div style={{ ...note, marginBottom: 4 }}>Each time the app is opened on a phone counts once. Nothing about the person or the phone is recorded.</div>
        <div style={{ margin: '0 -14px' }}><AnalyticsPanel projectId={projectId} /></div>
        <div style={box}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Installs, ratings and revenue</div>
          <div style={note}>These live in your store accounts: Google Play Console for Android and App Store Connect for iPhone. If you sell with RevenueCat, its dashboard shows subscribers and income. Reading them here needs each store&apos;s sign-in and approval, which is not set up yet.</div>
        </div>
      </div>
    );
  }
  return (
    <div>
      <div role="tablist" aria-label="Insights" style={{ display: 'flex', gap: 6, padding: '10px 14px 0' }}>
        <button type="button" role="tab" aria-selected={tab === 'overview'} style={pill(tab === 'overview')} onClick={() => setTab('overview')}>Overview</button>
        <button type="button" role="tab" aria-selected={tab === 'visitors'} style={pill(tab === 'visitors')} onClick={() => setTab('visitors')}>Visitors</button>
        <button type="button" role="tab" aria-selected={tab === 'google'} style={pill(tab === 'google')} onClick={() => setTab('google')}>Google</button>
      </div>
      {tab === 'overview' && <Overview projectId={projectId} kind={kind} />}
      {tab === 'visitors' && <AnalyticsPanel projectId={projectId} />}
      {tab === 'google' && <GoogleAnalytics projectId={projectId} />}
    </div>
  );
}
