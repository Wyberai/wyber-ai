'use client';
// SEO, step by step: what to do and in what order, with each step ticked off, then read the report Google gives you and act on it.
// Nothing is connected: the person follows the steps in their own Google account and brings back a downloaded file.
import { useEffect, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { ReportAnalyzer, SEARCH_STEPS } from './ReportAnalyzer';

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const;
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const;
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const;

export function SeoGuide({ projectId }: { projectId: string }) {
  const { project } = useEditorStore();
  const site = (project as { published_url?: string; deployed_url?: string } | null)?.published_url ?? project?.deployed_url ?? '';
  const sharedAddress = /(^|\/\/)(www\.)?wyberai\.com\//i.test(site);
  const key = `wyber-seo-steps-${projectId}`;
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => { try { setDone(JSON.parse(localStorage.getItem(key) ?? '[]')); } catch { setDone([]); } }, [key]);
  const tick = (id: string) => setDone(d => { const n = d.includes(id) ? d.filter(x => x !== id) : [...d, id]; try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* private mode */ } return n; });

  const steps: { id: string; title: string; body: React.ReactNode }[] = [
    { id: 'publish', title: 'Publish your site', body: site ? <>Your site is live at <strong>{site}</strong>.</> : 'Press Publish. Google can only find a site that is online.' },
    { id: 'scan', title: 'Fix what the scan finds', body: 'Run the scan above. Titles, descriptions and headings that say what you do are what Google reads first.' },
    { id: 'domain', title: 'Use your own address', body: sharedAddress ? 'Google needs to confirm the site is yours, and it cannot do that for a shared wyberai.com address. Connect your own domain (Domains and email, in the sidebar of your dashboard), then publish again.' : 'You are on your own address, which is what Google needs to confirm the site is yours.' },
    { id: 'console', title: 'Add the site to Google Search Console', body: <>Open search.google.com/search-console, press Add property, choose URL prefix, and enter your address. Google shows how to confirm it is yours: the simplest is a TXT record at your domain provider. {site && <span>Your sitemap is at <strong>{site.replace(/\/$/, '')}/sitemap.xml</strong>: paste it under Sitemaps and press Submit.</span>}</> },
    { id: 'wait', title: 'Wait a week or two', body: 'Google needs time to visit and list your pages. Share the link in the meantime: real visits help.' },
    { id: 'report', title: 'Download the report and read it here', body: 'Below. This is where you see which searches bring people, and which are close to the first page.' },
  ];

  return (
    <div style={{ padding: '10px 14px 14px', fontSize: 13, color: 'var(--ide-text)' }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }}>Get found on Google, step by step</div>
      <div style={{ ...note, marginBottom: 10 }}>Follow these in order. Tick each one when it is done. {done.length} of {steps.length} done.</div>
      <div style={box}>
        {steps.map((s, i) => (
          <label key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '7px 0', borderTop: i ? '1px solid var(--ide-border)' : 'none', cursor: 'pointer' }}>
            <input type="checkbox" checked={done.includes(s.id)} onChange={() => tick(s.id)} style={{ marginTop: 3 }} />
            <span><span style={{ fontWeight: 600, textDecoration: done.includes(s.id) ? 'line-through' : 'none' }}>{i + 1}. {s.title}</span><span style={{ display: 'block', ...note }}>{s.body}</span></span>
          </label>
        ))}
        <button type="button" style={{ ...small, marginTop: 6 }} onClick={() => window.open('https://search.google.com/search-console', '_blank', 'noopener,noreferrer')}>Open Google Search Console</button>
      </div>
      <ReportAnalyzer projectId={projectId} kind="search-console" title="Read your Google report" intro="Add the report Google gives you. We read it and tell you what to fix and what to write next." steps={SEARCH_STEPS} />
    </div>
  );
}
