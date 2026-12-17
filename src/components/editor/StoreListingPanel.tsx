'use client';
// Marketing for a phone app: the words for Google Play and the App Store, and what a store checks before it accepts an app.
// (A phone app has no web page for Google to read, so the web tools, Grow and Google search, do not apply to it.)
import { useEffect, useMemo, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { computeReadiness } from '@/lib/readiness';
import { LIMITS, problems, tidyKeywords, type Listing } from '@/lib/store-listing';
import { askChat } from './ReadinessPanel';

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const;
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const;
const primary = { ...small, background: 'var(--accent, var(--app-accent))', borderColor: 'var(--accent, var(--app-accent))', color: 'var(--app-text)' } as const;
const field = { width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' } as const;
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const;

const MANUAL = [
  { id: 'shots', label: 'Screenshots of the app on a phone (at least two for each store)' },
  { id: 'age', label: 'The age rating questionnaire answered in each store' },
  { id: 'safety', label: 'The data safety form (Google Play) and privacy details (App Store) filled in' },
  { id: 'support', label: 'A support address people can write to' },
  { id: 'accounts', label: 'A developer account in each store you will publish to' },
];

function Field({ label, value, max, rows = 1, onChange }: { label: string; value: string; max: number; rows?: number; onChange: (v: string) => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <label style={{ display: 'block', marginBottom: 8 }}>
      <span style={{ ...note, display: 'flex', justifyContent: 'space-between' }}><span>{label}</span><span style={{ color: value.length > max ? 'var(--app-bad)' : undefined }}>{value.length} / {max}</span></span>
      {rows > 1 ? <textarea value={value} rows={rows} onChange={e => onChange(e.target.value)} style={{ ...field, resize: 'vertical' }} /> : <input value={value} onChange={e => onChange(e.target.value)} style={field} />}
      <button type="button" style={{ ...small, marginTop: 4 }} onClick={async e => { e.preventDefault(); try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ } }}>{copied ? 'Copied' : 'Copy'}</button>
    </label>
  );
}

export function StoreListingPanel({ projectId }: { projectId?: string }) {
  const { files, project } = useEditorStore();
  const [listing, setListing] = useState<Listing | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [done, setDone] = useState<string[]>([]);
  const key = `wyber-store-check-${projectId}`;
  useEffect(() => { try { setDone(JSON.parse(localStorage.getItem(key) ?? '[]')); } catch { setDone([]); } }, [key]);
  const tick = (id: string) => setDone(d => { const n = d.includes(id) ? d.filter(x => x !== id) : [...d, id]; try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* private mode */ } return n; });

  const write = async () => {
    if (!projectId) return;
    setBusy(true); setMessage('');
    const res = await fetch('/api/store-listing/for-project', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) }).catch(() => null);
    const j = ((await res?.json().catch(() => null)) ?? {}) as { listing?: Listing; error?: string };
    setBusy(false);
    if (!res?.ok || !j.listing) { setMessage(j.error ?? 'Could not write the listing just now.'); return; }
    setListing(j.listing);
  };
  const set = (store: 'apple' | 'google', k: string, v: string) => setListing(l => (l ? { ...l, [store]: { ...l[store], [k]: v } } as Listing : l));

  const ready = useMemo(() => computeReadiness({ kind: 'mobile', name: project?.name ?? '', files: files as never, publishedUrl: null }), [files, project?.name]);
  const storeItems = ready.missing.filter(i => ['identity', 'assets', 'listing'].includes(i.area));
  const wrong = listing ? problems(listing) : [];
  if (!projectId) return <div style={{ padding: 16, ...note }}>Open a project to write its store listing.</div>;

  return (
    <div style={{ padding: 14, fontSize: 13, color: 'var(--ide-text)' }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }}>Store listing</div>
      <div style={{ ...note, marginBottom: 10 }}>The words people read on Google Play and the App Store, written for your app and held to each store&apos;s limits. You edit them, then paste each one into the store&apos;s own form.</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <button type="button" style={primary} disabled={busy} onClick={write}>{busy ? 'Writing…' : listing ? 'Write again' : 'Write my listing'}</button>
        <span style={note}>Free. Nothing is sent to a store.</span>
      </div>
      {message && <div role="status" style={{ ...note, color: 'var(--app-bad)', marginBottom: 10 }}>{message}</div>}

      {listing && (
        <>
          {wrong.length > 0 && <ul style={{ ...note, color: 'var(--app-warn)', margin: '0 0 10px', paddingLeft: 16 }}>{wrong.map(w => <li key={`${w.store}${w.field}`}>{w.text}</li>)}</ul>}
          <div style={box}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Google Play</div>
            <Field label="Title" max={LIMITS.google.title} value={listing.google.title} onChange={v => set('google', 'title', v)} />
            <Field label="Short description" max={LIMITS.google.short} value={listing.google.short} onChange={v => set('google', 'short', v)} />
            <Field label="Full description" max={LIMITS.google.full} rows={7} value={listing.google.full} onChange={v => set('google', 'full', v)} />
            <Field label="What is new" max={LIMITS.google.whatsNew} rows={2} value={listing.google.whatsNew} onChange={v => set('google', 'whatsNew', v)} />
          </div>
          <div style={box}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>App Store</div>
            <Field label="Name" max={LIMITS.apple.name} value={listing.apple.name} onChange={v => set('apple', 'name', v)} />
            <Field label="Subtitle" max={LIMITS.apple.subtitle} value={listing.apple.subtitle} onChange={v => set('apple', 'subtitle', v)} />
            <Field label="Promotional text" max={LIMITS.apple.promo} rows={2} value={listing.apple.promo} onChange={v => set('apple', 'promo', v)} />
            <Field label="Description" max={LIMITS.apple.description} rows={7} value={listing.apple.description} onChange={v => set('apple', 'description', v)} />
            <Field label="Keywords (comma separated, no spaces)" max={LIMITS.apple.keywords} value={listing.apple.keywords} onChange={v => set('apple', 'keywords', tidyKeywords(v) || v)} />
            <Field label="What is new" max={LIMITS.apple.whatsNew} rows={2} value={listing.apple.whatsNew} onChange={v => set('apple', 'whatsNew', v)} />
          </div>
        </>
      )}

      <div style={box}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>What your project still needs</div>
        {storeItems.length === 0 ? <div style={note}>The app&apos;s own files have what a store looks for: name, ids, icon, launch screen and a privacy policy.</div> : storeItems.map(i => (
          <div key={i.id} style={{ marginBottom: 8 }}>
            <div style={{ fontWeight: 600 }}>{i.title}</div>
            <div style={note}>{i.detail}</div>
            <button type="button" style={{ ...small, marginTop: 4 }} onClick={() => askChat(`Fix this in my phone app: ${i.title}. ${i.detail} ${i.fix ?? ''}`)}>Ask the chat to fix it</button>
          </div>
        ))}
      </div>

      <div style={box}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Done by you, in the stores</div>
        {MANUAL.map(m => <label key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6, cursor: 'pointer' }}><input type="checkbox" checked={done.includes(m.id)} onChange={() => tick(m.id)} style={{ marginTop: 3 }} /><span style={note}>{m.label}</span></label>)}
        <div style={note}>{done.length} of {MANUAL.length} done.</div>
      </div>
    </div>
  );
}
