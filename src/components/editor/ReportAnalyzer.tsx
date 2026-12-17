'use client';
// Bring a report, get next steps. The person downloads a report from Google Search Console, Google Analytics or a social network (nothing is
// connected to us), adds the file here, and we read it: what it says, what to fix, and what to do this week. The file is read here and not kept.
import { useState } from 'react';
import { askChat } from './ReadinessPanel';

type Kind = 'search-console' | 'ga4' | 'social';
interface Stat { label: string; value: string }
interface Finding { title: string; detail: string; tone: 'good' | 'warn' | 'info'; action?: string }
interface Result { kind: string; label: string; rows: number; stats: Stat[]; findings: Finding[]; notes: string[] }
interface Reply { analysis: Result; steps: string[]; error?: string }

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const;
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const;
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const;
const TONE = { good: 'var(--app-ok)', warn: 'var(--app-warn)', info: '#8b95a5' } as const;
const MAX = 1_500_000;

export function ReportAnalyzer({ projectId, kind, title, intro, steps }: { projectId: string; kind: Kind; title: string; intro: string; steps: string[] }) {
  const [results, setResults] = useState<{ name: string; reply: Reply }[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const read = async (file: File) => {
    setMessage('');
    if (file.size > MAX) { setMessage('That file is too large. Download a shorter date range, or one report at a time.'); return; }
    if (!/\.(csv|tsv|txt)$/i.test(file.name) && !/text|csv/.test(file.type)) { setMessage('Add a CSV file. If you downloaded Excel, open it and choose Save as CSV.'); return; }
    setBusy(true);
    try {
      const text = await file.text();
      const res = await fetch('/api/reports/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, text, kind }) });
      const reply = (await res.json().catch(() => ({}))) as Reply;
      if (!res.ok) { setMessage(reply.error ?? 'Could not read that file.'); return; }
      setResults(r => [{ name: file.name, reply }, ...r]);
    } catch { setMessage('Could not read that file.'); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ ...box, background: 'var(--sg-soft)' }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }}>{title}</div>
      <div style={{ ...note, marginBottom: 8 }}>{intro}</div>
      <details style={{ marginBottom: 8 }}>
        <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>How to download it</summary>
        <ol style={{ margin: '6px 0 0', paddingLeft: 18, ...note }}>{steps.map(s => <li key={s}>{s}</li>)}</ol>
      </details>
      <label style={{ ...small, display: 'inline-block' }}>
        {busy ? 'Reading…' : results.length ? 'Add another report' : 'Add your report (CSV)'}
        <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} />
      </label>
      <span style={{ ...note, marginLeft: 8 }}>It is read here and not kept.</span>
      {message && <div role="status" style={{ ...note, color: 'var(--app-bad)', marginTop: 8 }}>{message}</div>}

      {results.map(({ name, reply }, i) => {
        const a = reply.analysis;
        return (
          <div key={`${name}-${i}`} style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--ide-border)' }}>
            <div style={{ fontWeight: 600 }}>{a.kind === 'unknown' ? name : a.label} <span style={note}>· {name}</span></div>
            {a.notes.map(n => <div key={n} style={{ ...note, marginTop: 4 }}>{n}</div>)}
            {a.stats.length > 0 && <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '8px 0' }}>{a.stats.map(s => <div key={s.label}><div style={{ fontSize: 18, fontWeight: 800 }}>{s.value}</div><div style={note}>{s.label}</div></div>)}</div>}
            {a.findings.map(f => (
              <div key={f.title} style={{ marginBottom: 8, paddingLeft: 10, borderLeft: `3px solid ${TONE[f.tone]}` }}>
                <div style={{ fontWeight: 600 }}>{f.title}</div>
                <div style={note}>{f.detail}</div>
                {f.action && <button type="button" style={{ ...small, marginTop: 4 }} onClick={() => askChat(f.action!)}>Ask the chat to do it</button>}
              </div>
            ))}
            {reply.steps.length > 0 && (
              <div style={{ ...box, marginBottom: 0, background: 'rgba(34,197,94,0.06)' }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>What to do next</div>
                <ol style={{ margin: 0, paddingLeft: 18, ...note }}>{reply.steps.map(s => <li key={s} style={{ marginBottom: 3 }}>{s}</li>)}</ol>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export const GA4_STEPS = [
  'Open analytics.google.com and choose your property.',
  'Press Reports, then open one report: Pages and screens (under Engagement), Traffic acquisition (under Acquisition) or Events.',
  'Set the dates at the top right. The last 28 or 90 days works well.',
  'Press the share icon at the top right, then Download file, then Download CSV.',
  'Add the file here. Do the same for each report, one at a time: each one tells a different part of the story.',
];
export const SEARCH_STEPS = [
  'Open search.google.com/search-console and choose your site.',
  'Press Performance, then Search results. Set the dates to the last 3 months.',
  'Press Export at the top right and choose Download CSV. You get a zip file: open it.',
  'Add Queries.csv here first, then Pages.csv and Devices.csv if you like.',
];
export const SOCIAL_STEPS = [
  'LinkedIn: open your page or profile, press Analytics, then Content (or Post impressions), set the dates and press Export. If it downloads as Excel, open it and Save as CSV.',
  'Facebook and Instagram: open Meta Business Suite, press Insights, then Content, then Export data, and choose CSV.',
  'X: with a Premium account, open Analytics, set the dates and press Export data.',
  'Reddit gives no report. Copy the numbers into a spreadsheet with the columns Post, Date, Impressions, Likes, Comments, and save it as CSV.',
  'Add the file here. Posts from the last month or two give the clearest picture.',
];
